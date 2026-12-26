import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import cookieParser from "cookie-parser";
import cors from "cors";
import dotenv from "dotenv";
import express from "express";
import { ipKeyGenerator, rateLimit } from "express-rate-limit";
import multer from "multer";

import {
  assertAuthConfigForProduction,
  clearAuthCookie,
  getAuthenticatedUserFromRequest,
  hashPassword,
  requireAuth,
  sanitizeSecretValues,
  setAuthCookie,
  signSessionToken,
  verifyPassword,
} from "./auth.js";
import {
  DEFAULT_CHUNK_SIZE,
  makeStableTopicId,
  mergeAnalysisResults,
  mergeFlashcardResults,
  mergeQuizResults,
  normalizeKey,
  sanitizeCheckQuestions,
  splitTextIntoChunks,
} from "./chunking.js";
import {
  SUBJECT_FILE_SELECT_COLS,
  createDataRouter,
  getSubjectWithFiles,
  isProfileComplete,
  mapSubjectFileRow,
  rebuildSubjectCombinedMaterial,
} from "./data-routes.js";
import { getDb, getDbMode, getDbPath, initDb, safeJsonParse } from "./db.js";
import {
  generateChatReply,
  getAvailableChatProviders,
  sanitizeAiSecrets,
} from "./chat-providers.js";
import {
  AiServiceError,
  BUSY_ERROR_MESSAGE,
  generateJson,
  getGeminiModel,
  isAuthOrConfigError,
  isGeminiConfigured,
  isSafetyError,
} from "./gemini.js";
import {
  MAX_PDF_BYTES,
  PdfValidationError,
  extractPdfText,
  sanitizeFileName,
} from "./pdf.js";
import {
  ALREADY_GENERATED_MESSAGE,
  MAX_NOTES_PER_SUBJECT,
  NO_FILES_MESSAGE,
  SHORT_CONTENT_MESSAGE,
  combineSubjectSources,
  isSingleFileTooShort,
} from "./subject-files.js";
import {
  analyzeSchema,
  chatSchema,
  fileCategorySchema,
  flashcardsSchema,
  formatZodError,
  generateTopicQuestionsSchema,
  loginSchema,
  quizSchema,
  safeId,
  safeTopicId,
  signupSchema,
} from "./validate.js";

dotenv.config({ quiet: true });

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3001;
const DEFAULT_CLIENT_DIR = path.resolve(__dirname, "..", "dist", "client");

function resolveTrustProxy() {
  const raw = process.env.TRUST_PROXY?.trim();
  if (raw !== undefined && raw !== "") {
    if (raw === "false" || raw === "0") return false;
    if (raw === "true") return 1;
    const asNum = Number(raw);
    if (Number.isInteger(asNum) && asNum >= 0) return asNum;
    return raw;
  }
  return process.env.NODE_ENV === "production" ? 1 : false;
}

function getAllowedProductionOrigins() {
  const origins = new Set();
  for (const envKey of ["APP_URL", "RENDER_EXTERNAL_URL"]) {
    const raw = process.env[envKey]?.trim();
    if (!raw) continue;
    try {
      origins.add(new URL(raw).origin);
    } catch {
      // Ignore invalid URL env values
    }
  }
  return origins;
}

function buildContextLabel({ kind, course, degree, klass, board }) {
  if (kind === "school") {
    return [klass, board].filter(Boolean).join(" · ") || "School student";
  }
  return [course, degree].filter(Boolean).join(" · ") || "College student";
}

function isAllowedOrigin(origin) {
  if (!origin) return true;
  try {
    const url = new URL(origin);
    if (url.protocol !== "http:" && url.protocol !== "https:") return false;
    if (url.hostname === "localhost" || url.hostname === "127.0.0.1") return true;
    return getAllowedProductionOrigins().has(url.origin);
  } catch {
    return false;
  }
}

function sanitizeErrors(text) {
  return sanitizeSecretValues(sanitizeAiSecrets(text));
}

export function createApp({ staticDir = DEFAULT_CLIENT_DIR } = {}) {
  const app = express();

  app.disable("x-powered-by");

  const trustProxy = resolveTrustProxy();
  if (trustProxy !== false) {
    app.set("trust proxy", trustProxy);
  }

  app.use((_req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "no-referrer");
    next();
  });

  app.use(
    cors({
      origin(origin, callback) {
        if (isAllowedOrigin(origin)) return callback(null, true);
        return callback(null, false);
      },
      credentials: true,
      methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
      allowedHeaders: ["Content-Type"],
    }),
  );

  app.use(cookieParser());
  app.use(express.json({ limit: "2mb" }));

  // Prevent caching of API responses containing user data or auth state
  app.use("/api", (_req, res, next) => {
    res.setHeader("Cache-Control", "no-store");
    next();
  });

  // Ensure database tables exist before handling API requests (idempotent, runs once)
  app.use("/api", async (_req, _res, next) => {
    try {
      await initDb();
      next();
    } catch (error) {
      next(error);
    }
  });

  // Rate limiters
  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    limit: 20,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: {
      error: "Too many login or sign-up attempts. Please wait a few minutes and try again.",
    },
  });

  const aiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    limit: 30,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    keyGenerator: (req) => req.user?.id || ipKeyGenerator(req.ip || "unknown"),
    message: {
      error: "Too many AI requests in a short time. Please wait a few minutes and try again.",
    },
  });

  const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: MAX_PDF_BYTES,
      files: 1,
    },
    fileFilter(_req, file, callback) {
      const lowerName = (file.originalname || "").toLowerCase();
      const mime = (file.mimetype || "").toLowerCase();
      const isPdf =
        lowerName.endsWith(".pdf") && (mime === "application/pdf" || mime === "application/x-pdf");
      if (!isPdf) {
        return callback(new PdfValidationError("Only PDF files (.pdf) are allowed.", 400));
      }
      return callback(null, true);
    },
  });

  // ---------- Public routes (signup, login, logout, basic health) ----------

  app.get("/api/health", async (req, res) => {
    const user = await getAuthenticatedUserFromRequest(req);
    if (!user) {
      return res.json({ ok: true });
    }
    return res.json({
      ok: true,
      aiConfigured: isGeminiConfigured(),
      model: getGeminiModel(),
    });
  });

  app.post("/api/auth/signup", authLimiter, async (req, res) => {
    const parsed = signupSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: formatZodError(parsed.error) });
    }

    const { email, password } = parsed.data;
    const db = getDb();

    const existing = await db.get("SELECT id FROM users WHERE email = ?", email);
    if (existing) {
      return res.status(409).json({
        error: "An account with this email already exists. Please log in instead.",
      });
    }

    const id = crypto.randomUUID();
    const passwordHash = await hashPassword(password);
    const now = new Date().toISOString();

    try {
      await db.run(
        "INSERT INTO users (id, email, password_hash, created_at, updated_at) VALUES (?, ?, ?, ?, ?)",
        id,
        email,
        passwordHash,
        now,
        now,
      );
    } catch (error) {
      if (String(error?.message ?? "").toLowerCase().includes("unique")) {
        return res.status(409).json({
          error: "An account with this email already exists. Please log in instead.",
        });
      }
      throw error;
    }

    const user = { id, email };
    const token = signSessionToken(user);
    setAuthCookie(res, token);

    return res.status(201).json({
      user,
      profileCompleted: false,
    });
  });

  app.post("/api/auth/login", authLimiter, async (req, res) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: formatZodError(parsed.error) });
    }

    const { email, password } = parsed.data;
    const db = getDb();

    const row = await db.get("SELECT id, email, password_hash FROM users WHERE email = ?", email);

    if (!row) {
      return res.status(401).json({ error: "Invalid email or password." });
    }

    const valid = await verifyPassword(password, row.password_hash);
    if (!valid) {
      return res.status(401).json({ error: "Invalid email or password." });
    }

    const profileRow = await db.get(
      "SELECT is_student, kind, degree, course, klass, board FROM profiles WHERE user_id = ?",
      row.id,
    );

    const user = { id: row.id, email: row.email };
    const token = signSessionToken(user);
    setAuthCookie(res, token);

    return res.json({
      user,
      profileCompleted: isProfileComplete(profileRow),
    });
  });

  app.post("/api/auth/logout", (_req, res) => {
    clearAuthCookie(res);
    return res.json({ ok: true });
  });

  // ---------- Authentication gate for ALL remaining /api routes ----------

  app.use("/api", requireAuth);

  app.get("/api/auth/me", async (req, res) => {
    const db = getDb();
    const profileRow = await db.get(
      "SELECT is_student, kind, degree, course, klass, board FROM profiles WHERE user_id = ?",
      req.user.id,
    );

    return res.json({
      user: { id: req.user.id, email: req.user.email },
      profileCompleted: isProfileComplete(profileRow),
      aiConfigured: isGeminiConfigured(),
      model: getGeminiModel(),
    });
  });

  app.get("/api/chat/providers", async (_req, res) => {
    const status = await getAvailableChatProviders();
    return res.json(status);
  });

  // Saved user data CRUD routes
  app.use("/api", createDataRouter());

  // ---------- File upload & AI routes (protected) ----------

  app.post("/api/upload", upload.single("file"), async (req, res) => {
    if (!req.file) {
      return res.status(400).json({ error: "Please choose a PDF file to upload." });
    }
    if (!req.file.buffer || req.file.buffer.length === 0) {
      return res.status(400).json({ error: "The uploaded file is empty." });
    }

    const fileName = sanitizeFileName(req.file.originalname);
    const extracted = await extractPdfText(req.file.buffer);
    const id = crypto.randomUUID();

    return res.json({
      id,
      fileName,
      text: extracted.text,
      pageCount: extracted.pageCount,
      charCount: extracted.charCount,
      size: req.file.size,
    });
  });

  // Upload a PDF directly to a subject (syllabus, notes, or textbook)
  app.post("/api/subjects/:id/files", upload.single("file"), async (req, res) => {
    const categoryParsed = fileCategorySchema.safeParse(req.body?.category);
    if (!categoryParsed.success) {
      return res.status(400).json({ error: formatZodError(categoryParsed.error) });
    }
    const category = categoryParsed.data;

    if (!req.file) {
      return res.status(400).json({ error: "Please choose a PDF file to upload." });
    }
    if (!req.file.buffer || req.file.buffer.length === 0) {
      return res.status(400).json({ error: "The uploaded file is empty." });
    }

    const db = getDb();
    const subjectRow = await db.get(
      "SELECT * FROM subjects WHERE id = ? AND user_id = ?",
      req.params.id,
      req.user.id,
    );
    if (!subjectRow) {
      return res.status(404).json({ error: "Subject not found." });
    }

    if (category === "notes") {
      const existingNotes = await db.get(
        "SELECT COUNT(*) AS count FROM subject_files WHERE user_id = ? AND subject_id = ? AND category = 'notes'",
        req.user.id,
        req.params.id,
      );
      if (Number(existingNotes?.count ?? 0) >= MAX_NOTES_PER_SUBJECT) {
        return res.status(400).json({
          error: `You can upload up to ${MAX_NOTES_PER_SUBJECT} notes PDFs per subject.`,
        });
      }
    }

    const fileName = sanitizeFileName(req.file.originalname);
    const extracted = await extractPdfText(req.file.buffer);
    const now = new Date().toISOString();
    const fileId = `file-${crypto.randomUUID()}`;
    let replacedGeneratedFile = false;

    await db.transaction(async (tx) => {
      // Preserve an existing subject's legacy syllabus inside subject_files before adding notes/textbook
      // so future Generate runs combine all uploaded sources without losing or duplicating it.
      if (category !== "syllabus" && String(subjectRow.syllabus_text ?? "").trim().length > 0) {
        const hasSyllabusRow = await tx.get(
          "SELECT 1 FROM subject_files WHERE user_id = ? AND subject_id = ? AND category = 'syllabus'",
          req.user.id,
          req.params.id,
        );
        if (!hasSyllabusRow) {
          const legacyText = String(subjectRow.syllabus_text).trim();
          const legacyName = subjectRow.file_name || "Previously uploaded syllabus";
          await tx.run(
            `INSERT INTO subject_files (
              id, user_id, subject_id, category, file_name, extracted_text,
              page_count, char_count, size, is_legacy, is_generated, created_at
            ) VALUES (?, ?, ?, 'syllabus', ?, ?, 1, ?, 0, 1, 0, ?)`,
            `file-${crypto.randomUUID()}`,
            req.user.id,
            req.params.id,
            legacyName,
            legacyText,
            legacyText.length,
            subjectRow.created_at || now,
          );
        }
      }

      if (category === "syllabus" || category === "textbook") {
        const prevSlot = await tx.get(
          "SELECT id, is_generated FROM subject_files WHERE user_id = ? AND subject_id = ? AND category = ?",
          req.user.id,
          req.params.id,
          category,
        );
        if (prevSlot?.is_generated) {
          replacedGeneratedFile = true;
        }
        await tx.run(
          "DELETE FROM subject_files WHERE user_id = ? AND subject_id = ? AND category = ?",
          req.user.id,
          req.params.id,
          category,
        );
      }

      await tx.run(
        `INSERT INTO subject_files (
          id, user_id, subject_id, category, file_name, extracted_text,
          page_count, char_count, size, is_legacy, is_generated, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?)`,
        fileId,
        req.user.id,
        req.params.id,
        category,
        fileName,
        extracted.text,
        extracted.pageCount,
        extracted.charCount,
        req.file.size,
        now,
      );

      if (category === "syllabus") {
        await tx.run(
          "UPDATE subjects SET file_name = ?, updated_at = ? WHERE id = ? AND user_id = ?",
          fileName,
          now,
          req.params.id,
          req.user.id,
        );
      } else {
        await tx.run(
          "UPDATE subjects SET updated_at = ? WHERE id = ? AND user_id = ?",
          now,
          req.params.id,
          req.user.id,
        );
      }
    });

    if (replacedGeneratedFile) {
      await rebuildSubjectCombinedMaterial(db, req.user.id, req.params.id, {
        preserveLegacyIfEmpty: false,
      });
    }

    const insertedRow = await db.get(
      `SELECT ${SUBJECT_FILE_SELECT_COLS}
       FROM subject_files
       WHERE id = ? AND user_id = ?`,
      fileId,
      req.user.id,
    );
    const subject = await getSubjectWithFiles(db, req.user.id, req.params.id);

    return res.status(201).json({
      file: mapSubjectFileRow(insertedRow),
      subject,
    });
  });

  async function runSyllabusAnalysis({
    syllabusText,
    subject,
    kind,
    course,
    degree,
    klass,
    board,
  }) {
    const levelLabel = buildContextLabel({ kind, course, degree, klass, board });
    const chunks = splitTextIntoChunks(syllabusText, DEFAULT_CHUNK_SIZE);
    const isMultiChunk = chunks.length > 1;

    const systemInstruction = `You are an expert academic tutor and exam strategist helping students prepare from their real study material (syllabus, lecture notes, and/or textbook).
Return ONLY valid JSON matching the exact requested structure. Do not include markdown fences or extra text.
Base every topic, study guide item, and expected exam question strictly on the provided material. Never invent unrelated chapters.`;

    const topicRange = isMultiChunk ? "4 to 6" : "6 to 12";
    const questionRange = isMultiChunk ? "3 to 5" : "8 to 12";

    const chunkResults = [];
    let lastError = null;

    for (let i = 0; i < chunks.length; i += 1) {
      const chunkLabel = isMultiChunk ? `\nMaterial section: Part ${i + 1} of ${chunks.length}` : "";
      const prompt = `Analyze the following study material${isMultiChunk ? " section" : ""} and produce structured study material.

Subject: ${subject}
Academic context: ${levelLabel}${chunkLabel}

STUDY MATERIAL TEXT:
"""
${chunks[i]}
"""

Return a JSON object with exactly these three keys:
1. "topics": an array of ${topicRange} important topics from this material${isMultiChunk ? " section" : " (cover all major units)"}. Each item must have:
   - "id": short unique slug string (e.g. "topic-1")
   - "title": concise topic name
   - "priority": exactly one of "High", "Medium", or "Low"
   - "reason": 1 concise sentence explaining why it has that priority for exams
   - "summary": 2 to 3 clear, student-friendly sentences explaining the topic
   - "points": array of 3 to 5 concise key revision bullets
   - "checkQuestions": array of exactly 2 short multiple-choice questions to check understanding of this topic, each with:
     - "id": short string (e.g. "chk-1")
     - "question": short clear question
     - "options": array of exactly 4 short distinct options
     - "answer": integer 0, 1, 2, or 3 matching the correct option index
     - "explanation": 1 concise sentence explaining why that answer is right
2. "studyGuide": an array covering the same topics ordered strictly from High priority, then Medium, then Low. Each item must have:
   - "topicId": matching topic id
   - "order": 1-based integer
   - "title": topic name
   - "priority": "High" | "Medium" | "Low"
   - "reason": short priority reason
   - "summary": clear explanation focused on exam revision
   - "points": array of 3 to 5 key bullets
   - "estimatedTime": short estimate like "45 mins" or "1 hour"
   - "tips": 1 practical study or exam-writing tip
3. "expectedQuestions": an array of ${questionRange} likely important exam questions directly grounded in this material${isMultiChunk ? " section" : ""}. Each item must have:
   - "id": short unique string (e.g. "eq-1")
   - "question": the full exam question
   - "topicTitle": the related topic title
   - "priority": "High" | "Medium" | "Low"
   - "marks": realistic integer mark value (e.g. 2, 5, 10, or 13)
   - "type": exactly one of "Long Answer", "Short Answer", or "Problem"`;

      try {
        const raw = await generateJson({
          systemInstruction,
          prompt,
          temperature: 0.25,
          maxOutputTokens: 8192,
          validate: (data) =>
            Boolean(
              data &&
                Array.isArray(data.topics) &&
                data.topics.some(
                  (item) => item && typeof item.title === "string" && item.title.trim(),
                ),
            ),
        });
        chunkResults.push(raw);
      } catch (error) {
        if (isAuthOrConfigError(error) || isSafetyError(error) || !isGeminiConfigured()) {
          throw error;
        }
        lastError = error;
        console.warn(`[analyze] chunk ${i + 1}/${chunks.length} failed after retries`);
      }
    }

    if (chunkResults.length === 0) {
      throw lastError ?? new AiServiceError(BUSY_ERROR_MESSAGE, 503);
    }

    const { topics, studyGuide, expectedQuestions } = mergeAnalysisResults(chunkResults, {
      subject,
    });

    if (topics.length === 0) {
      throw new AiServiceError(
        "Could not identify topics from the uploaded files. Please make sure your PDFs contain readable study content.",
        422,
      );
    }

    return { topics, studyGuide, expectedQuestions };
  }

  async function runQuizAndFlashcardsForFile({
    fileText,
    subject,
    topics,
    quizCount = 6,
    flashcardCount = 8,
  }) {
    const topicList = topics
      .map(
        (t, i) =>
          `${i + 1}. [${t.id ?? `topic-${i + 1}`}] ${t.title} (${t.priority ?? "Medium"} priority)${t.summary ? `: ${t.summary}` : ""}`,
      )
      .join("\n");

    const chunks = fileText ? splitTextIntoChunks(fileText, DEFAULT_CHUNK_SIZE) : [""];
    const isMultiChunk = chunks.length > 1;
    const perChunkQuiz = isMultiChunk
      ? Math.max(2, Math.ceil(quizCount / chunks.length))
      : quizCount;
    const perChunkCards = isMultiChunk
      ? Math.max(2, Math.ceil(flashcardCount / chunks.length))
      : flashcardCount;

    const systemInstruction = `You are an expert exam preparation tutor. Return ONLY valid JSON with no markdown fences or extra text.
Base every quiz question and flashcard strictly on the provided study material and topics.`;

    const quizChunks = [];
    const flashcardChunks = [];
    let lastError = null;

    for (let i = 0; i < chunks.length; i += 1) {
      const chunkText = chunks[i];
      const prompt = `Generate practice quiz questions and study flashcards for this file.

Subject: ${subject}${isMultiChunk ? `\nMaterial section: Part ${i + 1} of ${chunks.length}` : ""}
${topicList ? `\nTopics:\n${topicList}` : ""}
${chunkText ? `\nSTUDY MATERIAL ${isMultiChunk ? "SECTION" : "TEXT"}:\n"""\n${chunkText}\n"""` : ""}

Return a JSON object with exactly these two keys:
{
  "questions": [
    {
      "id": "q-1",
      "topicId": "matching-topic-id",
      "topicTitle": "Topic name",
      "question": "Clear exam-style MCQ?",
      "options": ["Option A", "Option B", "Option C", "Option D"],
      "answer": 0,
      "explanation": "1 concise sentence explaining why this answer is correct."
    }
  ],
  "flashcards": [
    {
      "id": "fc-1",
      "topicTitle": "Topic name",
      "priority": "High",
      "front": "Clear question or key term prompt",
      "back": "Concise accurate answer (2-3 sentences)",
      "hint": "Optional short cue (under 12 words)"
    }
  ]
}

Rules:
- Generate ${perChunkQuiz} quiz questions (each with exactly 4 distinct options and integer "answer" 0-3).
- Generate ${perChunkCards} flashcards prioritizing High priority topics.`;

      try {
        const raw = await generateJson({
          systemInstruction,
          prompt,
          temperature: 0.35,
          maxOutputTokens: 6144,
          validate: (data) => {
            const hasQuestions =
              Array.isArray(data?.questions) &&
              data.questions.some(
                (q) =>
                  q &&
                  typeof q.question === "string" &&
                  q.question.trim() &&
                  Array.isArray(q.options) &&
                  q.options.length >= 4,
              );
            const hasCards =
              Array.isArray(data?.flashcards) &&
              data.flashcards.some(
                (c) =>
                  c &&
                  typeof c.front === "string" &&
                  c.front.trim() &&
                  typeof c.back === "string" &&
                  c.back.trim(),
              );
            return hasQuestions || hasCards;
          },
        });
        if (Array.isArray(raw?.questions)) quizChunks.push(raw.questions);
        if (Array.isArray(raw?.flashcards)) flashcardChunks.push(raw.flashcards);
      } catch (error) {
        if (isAuthOrConfigError(error) || isSafetyError(error) || !isGeminiConfigured()) {
          throw error;
        }
        lastError = error;
        console.warn(`[file-material] quiz/flashcards chunk ${i + 1}/${chunks.length} failed`);
      }
    }

    if (quizChunks.length === 0 && flashcardChunks.length === 0 && lastError) {
      throw lastError;
    }

    return {
      quiz: mergeQuizResults(quizChunks, { count: quizCount, topics, subject }),
      flashcards: mergeFlashcardResults(flashcardChunks, {
        count: flashcardCount,
        topics,
        subject,
      }),
    };
  }

  async function runTopicCheckQuestionsGeneration({ subject, topic, syllabusContext = "" }) {
    const systemInstruction = `You are an expert academic tutor creating quick self-check questions.
Return ONLY valid JSON with no markdown fences or extra text.
Every question must be short, clear, and strictly about the given topic.`;

    const pointsText = Array.isArray(topic.points) && topic.points.length > 0
      ? topic.points.map((p) => `- ${p}`).join("\n")
      : "";

    const prompt = `Generate exactly 2 short multiple-choice questions to check a student's understanding of this topic.

Subject: ${subject}
Topic: ${topic.title}
Summary: ${topic.summary || ""}
${pointsText ? `Key points:\n${pointsText}` : ""}
${syllabusContext ? `\nRelevant excerpt:\n"""\n${syllabusContext.slice(0, 6000)}\n"""` : ""}

Return a JSON object with this exact shape:
{
  "checkQuestions": [
    {
      "id": "chk-1",
      "question": "Short clear question about the topic?",
      "options": ["Option A", "Option B", "Option C", "Option D"],
      "answer": 0,
      "explanation": "1 concise sentence explaining why this answer is correct."
    }
  ]
}

Rules:
- Exactly 2 distinct questions.
- Exactly 4 short distinct options per question.
- "answer" must be an integer 0, 1, 2, or 3 matching the index of the correct option.
- Vary the correct answer index between the 2 questions.`;

    const raw = await generateJson({
      systemInstruction,
      prompt,
      temperature: 0.35,
      maxOutputTokens: 2048,
      validate: (data) => {
        const list = Array.isArray(data?.checkQuestions)
          ? data.checkQuestions
          : Array.isArray(data?.questions)
            ? data.questions
            : [];
        return list.some(
          (q) =>
            q &&
            typeof q.question === "string" &&
            q.question.trim() &&
            Array.isArray(q.options) &&
            q.options.length >= 2,
        );
      },
    });

    const rawList = Array.isArray(raw?.checkQuestions)
      ? raw.checkQuestions
      : Array.isArray(raw?.questions)
        ? raw.questions
        : [];
    const topicId = topic.topicId || topic.id || makeStableTopicId(topic.title);
    const cleaned = sanitizeCheckQuestions(rawList, topicId, 2);
    if (cleaned.length === 0) {
      throw new AiServiceError(BUSY_ERROR_MESSAGE, 503);
    }
    return cleaned;
  }

  function assignStableIdsToFileMaterial({ topics, studyGuide, quiz }, existingTopics = []) {
    const existingIdByKey = new Map();
    for (const t of Array.isArray(existingTopics) ? existingTopics : []) {
      if (t && typeof t.title === "string" && typeof t.id === "string" && t.id.trim()) {
        existingIdByKey.set(normalizeKey(t.title), t.id.trim());
      }
    }

    const oldToNewId = new Map();
    const idByTitleKey = new Map();
    const usedIds = new Set();

    const nextTopics = topics.map((t) => {
      const key = normalizeKey(t.title);
      let newId = existingIdByKey.get(key) || makeStableTopicId(t.title);
      if (usedIds.has(newId)) {
        let n = 2;
        while (usedIds.has(`${newId}-${n}`)) n += 1;
        newId = `${newId}-${n}`.slice(0, 120);
      }
      usedIds.add(newId);
      oldToNewId.set(t.id, newId);
      idByTitleKey.set(key, newId);

      const checkQuestions = sanitizeCheckQuestions(t.checkQuestions, newId, 2);
      return {
        ...t,
        id: newId,
        ...(checkQuestions.length > 0 ? { checkQuestions } : {}),
      };
    });

    const nextGuide = studyGuide.map((g, idx) => {
      const mappedId =
        oldToNewId.get(g.topicId) ??
        idByTitleKey.get(normalizeKey(g.title)) ??
        nextTopics[idx]?.id ??
        g.topicId;
      const matchingTopic = nextTopics.find((t) => t.id === mappedId);
      const checkQuestions = sanitizeCheckQuestions(
        matchingTopic?.checkQuestions ?? g.checkQuestions ?? [],
        mappedId,
        2,
      );
      return {
        ...g,
        topicId: mappedId,
        ...(checkQuestions.length > 0 ? { checkQuestions } : {}),
      };
    });

    const nextQuiz = (Array.isArray(quiz) ? quiz : []).map((q) => {
      const mappedId =
        (q.topicId && oldToNewId.get(q.topicId)) ||
        idByTitleKey.get(normalizeKey(q.topicTitle)) ||
        q.topicId;
      return mappedId ? { ...q, topicId: mappedId } : q;
    });

    return { topics: nextTopics, studyGuide: nextGuide, quiz: nextQuiz };
  }

  // Generate study material ONLY for "New" (not-yet-generated) files in a subject,
  // store each file's material separately, and merge into the subject's combined view.
  app.post("/api/subjects/:id/generate", aiLimiter, async (req, res) => {
    const subjectIdParsed = safeId.safeParse(req.params.id);
    if (!subjectIdParsed.success) {
      return res.status(400).json({ error: "Invalid subject ID." });
    }
    const subjectId = subjectIdParsed.data;

    const db = getDb();
    const subjectRow = await db.get(
      "SELECT * FROM subjects WHERE id = ? AND user_id = ?",
      subjectId,
      req.user.id,
    );
    if (!subjectRow) {
      return res.status(404).json({ error: "Subject not found." });
    }

    const fileRows = await db.all(
      `SELECT id, category, file_name, extracted_text, is_legacy, is_generated, created_at
       FROM subject_files
       WHERE user_id = ? AND subject_id = ?
       ORDER BY created_at ASC`,
      req.user.id,
      subjectId,
    );

    const profileRow = await db.get(
      "SELECT kind, degree, course, klass, board FROM profiles WHERE user_id = ?",
      req.user.id,
    );

    const kind = subjectRow.kind || profileRow?.kind || "college";
    const degree = subjectRow.degree || profileRow?.degree || "";
    const course = subjectRow.course || profileRow?.course || "";
    const klass = subjectRow.klass || profileRow?.klass || "";
    const board = subjectRow.board || profileRow?.board || "";

    // Backward compatibility: legacy subjects with syllabus_text and zero subject_files rows
    if (fileRows.length === 0) {
      const legacyText = String(subjectRow.syllabus_text ?? "").trim();
      if (!legacyText) {
        return res.status(400).json({ error: NO_FILES_MESSAGE });
      }
      if (Boolean(subjectRow.is_generated)) {
        const currentSubject = await getSubjectWithFiles(db, req.user.id, subjectId);
        return res.json({
          alreadyGenerated: true,
          message: ALREADY_GENERATED_MESSAGE,
          generatedCount: 0,
          generatedFileIds: [],
          subject: currentSubject,
        });
      }
      if (isSingleFileTooShort(legacyText)) {
        return res.status(422).json({
          error: SHORT_CONTENT_MESSAGE,
          code: "CONTENT_TOO_SHORT",
        });
      }

      const analysis = await runSyllabusAnalysis({
        syllabusText: legacyText,
        subject: subjectRow.name,
        kind,
        course,
        degree,
        klass,
        board,
      });
      const extras = await runQuizAndFlashcardsForFile({
        fileText: legacyText,
        subject: subjectRow.name,
        topics: analysis.topics,
      });
      const stabilized = assignStableIdsToFileMaterial({
        topics: analysis.topics,
        studyGuide: analysis.studyGuide,
        quiz: extras.quiz,
      });
      const now = new Date().toISOString();

      await db.run(
        `UPDATE subjects
         SET kind = ?, degree = ?, course = ?, klass = ?, board = ?,
             topics_json = ?, study_guide_json = ?, expected_questions_json = ?,
             quiz_json = ?, flashcards_json = ?, is_generated = 1, updated_at = ?
         WHERE id = ? AND user_id = ?`,
        kind,
        degree,
        course,
        klass,
        board,
        JSON.stringify(stabilized.topics),
        JSON.stringify(stabilized.studyGuide),
        JSON.stringify(analysis.expectedQuestions),
        JSON.stringify(stabilized.quiz),
        JSON.stringify(extras.flashcards),
        now,
        subjectId,
        req.user.id,
      );

      const updatedSubject = await getSubjectWithFiles(db, req.user.id, subjectId);
      return res.json({
        alreadyGenerated: false,
        generatedCount: 1,
        generatedFileIds: [],
        subject: updatedSubject,
      });
    }

    const newFiles = fileRows.filter((row) => !Boolean(row.is_generated));

    // Never regenerate files that are already generated
    if (newFiles.length === 0) {
      const currentSubject = await getSubjectWithFiles(db, req.user.id, subjectId);
      return res.json({
        alreadyGenerated: true,
        message: ALREADY_GENERATED_MESSAGE,
        generatedCount: 0,
        generatedFileIds: [],
        subject: currentSubject,
      });
    }

    if (fileRows.length === 1 && isSingleFileTooShort(String(newFiles[0].extracted_text ?? ""))) {
      return res.status(422).json({
        error: SHORT_CONTENT_MESSAGE,
        code: "CONTENT_TOO_SHORT",
      });
    }

    const existingTopics = safeJsonParse(subjectRow.topics_json, []);
    const generatedFileIds = [];
    let lastError = null;

    for (const fileRow of newFiles) {
      const rawText = String(fileRow.extracted_text ?? "").trim();
      if (rawText.length < 20) {
        if (newFiles.length === 1 && fileRows.length === 1) {
          return res.status(422).json({
            error: SHORT_CONTENT_MESSAGE,
            code: "CONTENT_TOO_SHORT",
          });
        }
        continue;
      }

      const categoryLabel = String(fileRow.category || "material").toUpperCase();
      const labeledText = `=== ${categoryLabel}: ${fileRow.file_name} ===\n${rawText}`.slice(
        0,
        80000,
      );

      try {
        const analysis = await runSyllabusAnalysis({
          syllabusText: labeledText,
          subject: subjectRow.name,
          kind,
          course,
          degree,
          klass,
          board,
        });

        const extras = await runQuizAndFlashcardsForFile({
          fileText: labeledText,
          subject: subjectRow.name,
          topics: analysis.topics,
        });

        const stabilized = assignStableIdsToFileMaterial(
          {
            topics: analysis.topics,
            studyGuide: analysis.studyGuide,
            quiz: extras.quiz,
          },
          existingTopics,
        );

        const now = new Date().toISOString();
        await db.run(
          `UPDATE subject_files
           SET is_generated = 1,
               topics_json = ?,
               study_guide_json = ?,
               expected_questions_json = ?,
               quiz_json = ?,
               flashcards_json = ?,
               generated_at = ?
           WHERE id = ? AND subject_id = ? AND user_id = ?`,
          JSON.stringify(stabilized.topics),
          JSON.stringify(stabilized.studyGuide),
          JSON.stringify(analysis.expectedQuestions),
          JSON.stringify(stabilized.quiz),
          JSON.stringify(extras.flashcards),
          now,
          fileRow.id,
          subjectId,
          req.user.id,
        );

        generatedFileIds.push(fileRow.id);
      } catch (error) {
        if (isAuthOrConfigError(error) || isSafetyError(error) || !isGeminiConfigured()) {
          if (generatedFileIds.length > 0) {
            await rebuildSubjectCombinedMaterial(db, req.user.id, subjectId, {
              preserveLegacyIfEmpty: false,
            });
          }
          throw error;
        }
        lastError = error;
        console.warn(`[generate] file generation failed after retries for ${fileRow.id}`);
      }
    }

    if (generatedFileIds.length === 0) {
      throw (
        lastError ??
        new AiServiceError(
          SHORT_CONTENT_MESSAGE,
          422,
        )
      );
    }

    await db.run(
      `UPDATE subjects
       SET kind = ?, degree = ?, course = ?, klass = ?, board = ?, updated_at = ?
       WHERE id = ? AND user_id = ?`,
      kind,
      degree,
      course,
      klass,
      board,
      new Date().toISOString(),
      subjectId,
      req.user.id,
    );

    const updatedSubject = await rebuildSubjectCombinedMaterial(db, req.user.id, subjectId, {
      preserveLegacyIfEmpty: false,
    });

    return res.json({
      alreadyGenerated: false,
      generatedCount: generatedFileIds.length,
      generatedFileIds,
      subject: updatedSubject,
    });
  });

  // Lazily generate (and cache permanently) 2 short MCQs for a topic (used for old subjects)
  app.post("/api/subjects/:id/topics/:topicId/questions", aiLimiter, async (req, res) => {
    const subjectIdParsed = safeId.safeParse(req.params.id);
    const topicIdParsed = safeTopicId.safeParse(req.params.topicId);
    if (!subjectIdParsed.success || !topicIdParsed.success) {
      return res.status(400).json({ error: "Invalid subject or topic ID." });
    }

    const bodyParsed = generateTopicQuestionsSchema.safeParse(req.body ?? {});
    if (!bodyParsed.success) {
      return res.status(400).json({ error: formatZodError(bodyParsed.error) });
    }

    const subjectId = subjectIdParsed.data;
    const topicId = topicIdParsed.data;
    const { fileId } = bodyParsed.data;

    const db = getDb();
    const subjectRow = await db.get(
      "SELECT * FROM subjects WHERE id = ? AND user_id = ?",
      subjectId,
      req.user.id,
    );
    if (!subjectRow) {
      return res.status(404).json({ error: "Subject not found." });
    }

    const subjectTopics = safeJsonParse(subjectRow.topics_json, []);
    const subjectGuide = safeJsonParse(subjectRow.study_guide_json, []);

    let fileRow = null;
    if (fileId) {
      fileRow = await db.get(
        `SELECT id, extracted_text, topics_json, study_guide_json
         FROM subject_files
         WHERE id = ? AND subject_id = ? AND user_id = ?`,
        fileId,
        subjectId,
        req.user.id,
      );
      if (!fileRow) {
        return res.status(404).json({ error: "File not found." });
      }
    }

    const fileTopics = fileRow ? safeJsonParse(fileRow.topics_json, []) : [];
    const fileGuide = fileRow ? safeJsonParse(fileRow.study_guide_json, []) : [];

    const findEntry = (guideList, topicList) => ({
      g: guideList.find((item) => item && item.topicId === topicId),
      t: topicList.find((item) => item && item.id === topicId),
    });

    let found = fileRow ? findEntry(fileGuide, fileTopics) : findEntry(subjectGuide, subjectTopics);
    if (!found.g && !found.t) {
      found = findEntry(subjectGuide, subjectTopics);
    }

    const topicEntry = found.g || found.t;
    if (!topicEntry) {
      return res.status(404).json({ error: "Topic not found." });
    }

    const existingQuestions =
      Array.isArray(found.g?.checkQuestions) && found.g.checkQuestions.length > 0
        ? found.g.checkQuestions
        : Array.isArray(found.t?.checkQuestions)
          ? found.t.checkQuestions
          : [];

    // Reuse cached questions immediately without calling Gemini
    if (existingQuestions.length > 0) {
      const subject = await getSubjectWithFiles(db, req.user.id, subjectId);
      return res.json({
        topicId,
        checkQuestions: existingQuestions,
        cached: true,
        subject,
      });
    }

    const syllabusContext = fileRow
      ? String(fileRow.extracted_text ?? "")
      : String(subjectRow.syllabus_text ?? "");

    const checkQuestions = await runTopicCheckQuestionsGeneration({
      subject: subjectRow.name,
      topic: topicEntry,
      syllabusContext,
    });

    const targetTitleKey = normalizeKey(topicEntry.title);
    const now = new Date().toISOString();

    const patchList = (list, isGuide) =>
      list.map((item) => {
        if (!item) return item;
        const idMatches = isGuide ? item.topicId === topicId : item.id === topicId;
        const titleMatches = targetTitleKey && normalizeKey(item.title) === targetTitleKey;
        if (!idMatches && !titleMatches) return item;
        const resolvedId = isGuide ? item.topicId : item.id;
        return {
          ...item,
          checkQuestions: sanitizeCheckQuestions(checkQuestions, resolvedId || topicId, 2),
        };
      });

    // Update subject combined JSON
    const updatedSubjectTopics = patchList(subjectTopics, false);
    const updatedSubjectGuide = patchList(subjectGuide, true);
    await db.run(
      `UPDATE subjects
       SET topics_json = ?, study_guide_json = ?, updated_at = ?
       WHERE id = ? AND user_id = ?`,
      JSON.stringify(updatedSubjectTopics),
      JSON.stringify(updatedSubjectGuide),
      now,
      subjectId,
      req.user.id,
    );

    // Also update any generated subject_files rows containing this topic so single-file view stays in sync
    const allGeneratedFiles = await db.all(
      `SELECT id, topics_json, study_guide_json
       FROM subject_files
       WHERE user_id = ? AND subject_id = ? AND is_generated = 1`,
      req.user.id,
      subjectId,
    );

    for (const f of allGeneratedFiles) {
      const fTopics = safeJsonParse(f.topics_json, []);
      const fGuide = safeJsonParse(f.study_guide_json, []);
      const hasMatch =
        fTopics.some(
          (item) =>
            item &&
            (item.id === topicId ||
              (targetTitleKey && normalizeKey(item.title) === targetTitleKey)),
        ) ||
        fGuide.some(
          (item) =>
            item &&
            (item.topicId === topicId ||
              (targetTitleKey && normalizeKey(item.title) === targetTitleKey)),
        );
      if (!hasMatch) continue;
      await db.run(
        `UPDATE subject_files
         SET topics_json = ?, study_guide_json = ?
         WHERE id = ? AND subject_id = ? AND user_id = ?`,
        JSON.stringify(patchList(fTopics, false)),
        JSON.stringify(patchList(fGuide, true)),
        f.id,
        subjectId,
        req.user.id,
      );
    }

    const updatedSubject = await getSubjectWithFiles(db, req.user.id, subjectId);
    return res.json({
      topicId,
      checkQuestions,
      cached: false,
      subject: updatedSubject,
    });
  });

  app.post("/api/analyze", aiLimiter, async (req, res) => {
    const parsed = analyzeSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: formatZodError(parsed.error) });
    }

    const result = await runSyllabusAnalysis(parsed.data);
    return res.json(result);
  });

  app.post("/api/chat", aiLimiter, async (req, res) => {
    const parsed = chatSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: formatZodError(parsed.error) });
    }

    const {
      provider,
      message,
      history,
      syllabusText,
      subject,
      kind,
      course,
      degree,
      klass,
      board,
      topics,
    } = parsed.data;

    const levelLabel = buildContextLabel({ kind, course, degree, klass, board });
    const result = await generateChatReply({
      provider,
      message,
      history,
      syllabusText,
      subject,
      levelLabel,
      topics,
    });

    return res.json(result);
  });

  app.post("/api/quiz", aiLimiter, async (req, res) => {
    const parsed = quizSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: formatZodError(parsed.error) });
    }

    const { syllabusText, subject, topics, count } = parsed.data;
    if (!syllabusText && topics.length === 0) {
      return res.status(400).json({
        error: "Please upload a syllabus and generate study material on the Dashboard first.",
      });
    }

    const topicList = topics
      .map(
        (t, i) =>
          `${i + 1}. [${t.id ?? `topic-${i + 1}`}] ${t.title} (${t.priority ?? "Medium"} priority)${t.summary ? `: ${t.summary}` : ""}`,
      )
      .join("\n");

    const chunks = syllabusText ? splitTextIntoChunks(syllabusText, DEFAULT_CHUNK_SIZE) : [""];
    const isMultiChunk = chunks.length > 1;
    const perChunkCount = isMultiChunk ? Math.max(2, Math.ceil(count / chunks.length)) : count;

    const systemInstruction = `You are an expert exam question writer. Return ONLY valid JSON with no markdown fences or extra text.
Every question must be strictly based on the provided subject topics and syllabus.`;

    const chunkLists = [];
    let lastError = null;

    for (let i = 0; i < chunks.length; i += 1) {
      const chunkText = chunks[i];
      const prompt = `Generate ${perChunkCount} multiple-choice questions (MCQs) for exam preparation.

Subject: ${subject}${isMultiChunk ? `\nSyllabus section: Part ${i + 1} of ${chunks.length}` : ""}
${topicList ? `\nTopics:\n${topicList}` : ""}
${chunkText ? `\nSyllabus ${isMultiChunk ? "section" : "excerpt"}:\n"""\n${chunkText}\n"""` : ""}

Return a JSON object with this exact shape:
{
  "questions": [
    {
      "id": "q-1",
      "topicId": "topic-1",
      "topicTitle": "Topic name",
      "question": "Clear exam-style question?",
      "options": ["Option A", "Option B", "Option C", "Option D"],
      "answer": 0,
      "explanation": "1-2 sentence explanation of why this answer is correct."
    }
  ]
}

Rules:
- Exactly 4 distinct, plausible options per question.
- "answer" must be an integer 0, 1, 2, or 3 matching the index of the correct option.
- Vary the correct answer index across questions.
- ${isMultiChunk ? "Focus questions on the concepts covered in THIS syllabus section." : "Prioritize High priority topics while covering the syllabus broadly."}`;

      try {
        const raw = await generateJson({
          systemInstruction,
          prompt,
          temperature: 0.4,
          maxOutputTokens: 4096,
          validate: (data) => {
            const list = Array.isArray(data?.questions) ? data.questions : Array.isArray(data) ? data : [];
            return list.some(
              (q) =>
                q &&
                typeof q.question === "string" &&
                q.question.trim() &&
                Array.isArray(q.options) &&
                q.options.length >= 4,
            );
          },
        });
        const rawList = Array.isArray(raw?.questions) ? raw.questions : Array.isArray(raw) ? raw : [];
        chunkLists.push(rawList);
      } catch (error) {
        if (isAuthOrConfigError(error) || isSafetyError(error) || !isGeminiConfigured()) {
          throw error;
        }
        lastError = error;
        console.warn(`[quiz] chunk ${i + 1}/${chunks.length} failed after retries`);
      }
    }

    if (chunkLists.length === 0) {
      throw lastError ?? new AiServiceError(BUSY_ERROR_MESSAGE, 503);
    }

    const questions = mergeQuizResults(chunkLists, { count, topics, subject });

    if (questions.length === 0) {
      throw new AiServiceError(BUSY_ERROR_MESSAGE, 503);
    }

    return res.json({ questions });
  });

  app.post("/api/flashcards", aiLimiter, async (req, res) => {
    const parsed = flashcardsSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: formatZodError(parsed.error) });
    }

    const { syllabusText, subject, topics, count } = parsed.data;
    if (!syllabusText && topics.length === 0) {
      return res.status(400).json({
        error: "Please upload a syllabus and generate study material on the Dashboard first.",
      });
    }

    const topicList = topics
      .map(
        (t, i) =>
          `${i + 1}. ${t.title} (${t.priority ?? "Medium"} priority)${t.summary ? `: ${t.summary}` : ""}`,
      )
      .join("\n");

    const chunks = syllabusText ? splitTextIntoChunks(syllabusText, DEFAULT_CHUNK_SIZE) : [""];
    const isMultiChunk = chunks.length > 1;
    const perChunkCount = isMultiChunk ? Math.max(2, Math.ceil(count / chunks.length)) : count;

    const systemInstruction = `You are an expert study-card creator. Return ONLY valid JSON with no markdown fences or extra text.
Every flashcard must be concise, accurate, and based strictly on the provided syllabus and topics.`;

    const chunkLists = [];
    let lastError = null;

    for (let i = 0; i < chunks.length; i += 1) {
      const chunkText = chunks[i];
      const prompt = `Generate ${perChunkCount} study flashcards for quick exam revision.

Subject: ${subject}${isMultiChunk ? `\nSyllabus section: Part ${i + 1} of ${chunks.length}` : ""}
${topicList ? `\nTopics:\n${topicList}` : ""}
${chunkText ? `\nSyllabus ${isMultiChunk ? "section" : "excerpt"}:\n"""\n${chunkText}\n"""` : ""}

Return a JSON object with this exact shape:
{
  "flashcards": [
    {
      "id": "fc-1",
      "topicTitle": "Topic name",
      "priority": "High",
      "front": "Clear question or key term prompt on the front of the card",
      "back": "Concise, accurate answer or explanation (2-4 sentences or key formula/bullets)",
      "hint": "Optional short memory cue or keyword (under 12 words)"
    }
  ]
}

${isMultiChunk ? "Focus flashcards on the concepts covered in THIS syllabus section." : "Prioritize High priority topics and keep answers easy to recall during revision."}`;

      try {
        const raw = await generateJson({
          systemInstruction,
          prompt,
          temperature: 0.4,
          maxOutputTokens: 4096,
          validate: (data) => {
            const list = Array.isArray(data?.flashcards)
              ? data.flashcards
              : Array.isArray(data)
                ? data
                : [];
            return list.some(
              (c) =>
                c &&
                typeof c.front === "string" &&
                c.front.trim() &&
                typeof c.back === "string" &&
                c.back.trim(),
            );
          },
        });
        const rawList = Array.isArray(raw?.flashcards) ? raw.flashcards : Array.isArray(raw) ? raw : [];
        chunkLists.push(rawList);
      } catch (error) {
        if (isAuthOrConfigError(error) || isSafetyError(error) || !isGeminiConfigured()) {
          throw error;
        }
        lastError = error;
        console.warn(`[flashcards] chunk ${i + 1}/${chunks.length} failed after retries`);
      }
    }

    if (chunkLists.length === 0) {
      throw lastError ?? new AiServiceError(BUSY_ERROR_MESSAGE, 503);
    }

    const flashcards = mergeFlashcardResults(chunkLists, { count, topics, subject });

    if (flashcards.length === 0) {
      throw new AiServiceError(BUSY_ERROR_MESSAGE, 503);
    }

    return res.json({ flashcards });
  });

  // Unknown API endpoints always return JSON 404
  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "API endpoint not found." });
  });

  // Serve built frontend static assets and SPA fallback when available
  const resolvedStaticDir = staticDir ? path.resolve(staticDir) : "";
  const indexHtmlPath = resolvedStaticDir ? path.join(resolvedStaticDir, "index.html") : "";
  const hasFrontendBuild = Boolean(indexHtmlPath && fs.existsSync(indexHtmlPath));

  if (hasFrontendBuild) {
    const assetsDir = path.join(resolvedStaticDir, "assets");
    if (fs.existsSync(assetsDir)) {
      app.use(
        "/assets",
        express.static(assetsDir, {
          maxAge: "1y",
          immutable: true,
          fallthrough: false,
        }),
      );
    }

    app.use(
      express.static(resolvedStaticDir, {
        index: false,
        maxAge: "1h",
      }),
    );

    app.use((req, res, next) => {
      if (req.method !== "GET" && req.method !== "HEAD") return next();
      if (req.path.startsWith("/api")) return next();
      res.setHeader("Cache-Control", "no-cache");
      return res.sendFile(indexHtmlPath);
    });
  } else {
    app.use((_req, res) => {
      res.status(404).json({ error: "API endpoint not found." });
    });
  }

  // Central error handler (never expose API keys, JWT secrets, passwords, or stack traces)
  app.use((err, _req, res, _next) => {
    if (err instanceof multer.MulterError) {
      if (err.code === "LIMIT_FILE_SIZE") {
        return res.status(413).json({
          error: "File is too large. Please upload a PDF smaller than 10 MB.",
        });
      }
      return res.status(400).json({ error: "File upload error. Please upload a single PDF file." });
    }
    if (err instanceof PdfValidationError || err instanceof AiServiceError) {
      return res.status(err.statusCode).json({ error: sanitizeErrors(err.message) });
    }
    if (err?.type === "entity.parse.failed") {
      return res.status(400).json({ error: "Invalid JSON in request body." });
    }
    if (err?.type === "entity.too.large") {
      return res.status(413).json({ error: "Request payload is too large." });
    }

    console.error("[server error]", sanitizeErrors(err?.message ?? "Unexpected error"));
    return res.status(500).json({ error: "An unexpected server error occurred. Please try again." });
  });

  return app;
}

const isMainModule =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMainModule) {
  const isProd = process.env.NODE_ENV === "production";
  const host = process.env.HOST?.trim() || (isProd ? "0.0.0.0" : "127.0.0.1");

  Promise.resolve()
    .then(async () => {
      assertAuthConfigForProduction();
      await initDb();
      const app = createApp();
      app.listen(PORT, host, () => {
        const dbMode = getDbMode();
        const dbLabel = dbMode === "turso" ? "Turso" : `SQLite (${getDbPath()})`;
        const aiStatus = isGeminiConfigured()
          ? `Gemini configured (model: ${getGeminiModel()})`
          : "GEMINI_API_KEY not set";
        const frontendStatus = fs.existsSync(path.join(DEFAULT_CLIENT_DIR, "index.html"))
          ? "serving built frontend"
          : "API only (no built frontend found)";
        console.log(
          `Smart Study Material AI listening on http://${host}:${PORT} — DB: ${dbLabel} — ${aiStatus} — ${frontendStatus}`,
        );
      });
    })
    .catch((error) => {
      console.error("[startup failed]", sanitizeErrors(error?.message ?? "Unexpected startup error"));
      process.exit(1);
    });
}
