import crypto from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import cookieParser from "cookie-parser";
import cors from "cors";
import dotenv from "dotenv";
import express from "express";
import { ipKeyGenerator, rateLimit } from "express-rate-limit";
import multer from "multer";

import {
  clearAuthCookie,
  getAuthenticatedUserFromRequest,
  hashPassword,
  requireAuth,
  sanitizeSecretValues,
  setAuthCookie,
  signSessionToken,
  verifyPassword,
} from "./auth.js";
import { createDataRouter } from "./data-routes.js";
import { getDb, getDbPath } from "./db.js";
import {
  AiServiceError,
  generateJson,
  generateText,
  getGeminiModel,
  isGeminiConfigured,
  sanitizeSecret,
} from "./gemini.js";
import {
  MAX_PDF_BYTES,
  PdfValidationError,
  extractPdfText,
  sanitizeFileName,
} from "./pdf.js";
import {
  analyzeSchema,
  chatSchema,
  flashcardsSchema,
  formatZodError,
  loginSchema,
  quizSchema,
  signupSchema,
} from "./validate.js";

dotenv.config({ quiet: true });

const PORT = Number(process.env.PORT) || 3001;
const PRIORITY_ORDER = { High: 0, Medium: 1, Low: 2 };
const MAX_STORED_DOCS = 50;

// In-memory store for uploaded documents (scoped per user, capped to prevent unbounded growth)
const uploadedDocs = new Map();

function storeDocument(doc) {
  if (uploadedDocs.size >= MAX_STORED_DOCS) {
    const oldestKey = uploadedDocs.keys().next().value;
    if (oldestKey) uploadedDocs.delete(oldestKey);
  }
  uploadedDocs.set(doc.id, doc);
}

function normalizePriority(value) {
  const v = String(value ?? "").trim().toLowerCase();
  if (v === "high") return "High";
  if (v === "low") return "Low";
  return "Medium";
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
    return (
      (url.protocol === "http:" || url.protocol === "https:") &&
      (url.hostname === "localhost" || url.hostname === "127.0.0.1")
    );
  } catch {
    return false;
  }
}

function sanitizeErrors(text) {
  return sanitizeSecretValues(sanitizeSecret(text));
}

export function createApp() {
  // Ensure SQLite database and tables are initialized
  getDb();

  const app = express();

  app.disable("x-powered-by");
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

  app.get("/api/health", (req, res) => {
    const user = getAuthenticatedUserFromRequest(req);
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

    const existing = db.prepare("SELECT id FROM users WHERE email = ?").get(email);
    if (existing) {
      return res.status(409).json({
        error: "An account with this email already exists. Please log in instead.",
      });
    }

    const id = crypto.randomUUID();
    const passwordHash = await hashPassword(password);
    const now = new Date().toISOString();

    try {
      db.prepare(
        "INSERT INTO users (id, email, password_hash, created_at, updated_at) VALUES (?, ?, ?, ?, ?)",
      ).run(id, email, passwordHash, now, now);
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

    const row = db
      .prepare("SELECT id, email, password_hash FROM users WHERE email = ?")
      .get(email);

    if (!row) {
      return res.status(401).json({ error: "Invalid email or password." });
    }

    const valid = await verifyPassword(password, row.password_hash);
    if (!valid) {
      return res.status(401).json({ error: "Invalid email or password." });
    }

    const profileRow = db
      .prepare("SELECT user_id FROM profiles WHERE user_id = ?")
      .get(row.id);

    const user = { id: row.id, email: row.email };
    const token = signSessionToken(user);
    setAuthCookie(res, token);

    return res.json({
      user,
      profileCompleted: Boolean(profileRow),
    });
  });

  app.post("/api/auth/logout", (_req, res) => {
    clearAuthCookie(res);
    return res.json({ ok: true });
  });

  // ---------- Authentication gate for ALL remaining /api routes ----------

  app.use("/api", requireAuth);

  app.get("/api/auth/me", (req, res) => {
    const db = getDb();
    const profileRow = db
      .prepare("SELECT user_id FROM profiles WHERE user_id = ?")
      .get(req.user.id);

    return res.json({
      user: { id: req.user.id, email: req.user.email },
      profileCompleted: Boolean(profileRow),
      aiConfigured: isGeminiConfigured(),
      model: getGeminiModel(),
    });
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

    const record = {
      id,
      userId: req.user.id,
      fileName,
      text: extracted.text,
      pageCount: extracted.pageCount,
      charCount: extracted.charCount,
      size: req.file.size,
      createdAt: new Date().toISOString(),
    };

    storeDocument(record);

    return res.json({
      id: record.id,
      fileName: record.fileName,
      text: record.text,
      pageCount: record.pageCount,
      charCount: record.charCount,
      size: record.size,
    });
  });

  app.post("/api/analyze", aiLimiter, async (req, res) => {
    const parsed = analyzeSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: formatZodError(parsed.error) });
    }

    const { syllabusText, subject, kind, course, degree, klass, board } = parsed.data;
    const levelLabel = buildContextLabel({ kind, course, degree, klass, board });
    const trimmedSyllabus = syllabusText.slice(0, 50000);

    const systemInstruction = `You are an expert academic tutor and exam strategist helping students prepare from their real syllabus.
Return ONLY valid JSON matching the exact requested structure. Do not include markdown fences or extra text.
Base every topic, study guide item, and expected exam question strictly on the provided syllabus text. Never invent unrelated chapters.`;

    const prompt = `Analyze the following syllabus and produce structured study material.

Subject: ${subject}
Academic context: ${levelLabel}

SYLLABUS TEXT:
"""
${trimmedSyllabus}
"""

Return a JSON object with exactly these three keys:
1. "topics": an array of 6 to 12 important topics from the syllabus (cover all major units). Each item must have:
   - "id": short unique slug string (e.g. "topic-1")
   - "title": concise topic name
   - "priority": exactly one of "High", "Medium", or "Low"
   - "reason": 1 concise sentence explaining why it has that priority for exams
   - "summary": 2 to 3 clear, student-friendly sentences explaining the topic
   - "points": array of 3 to 5 concise key revision bullets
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
3. "expectedQuestions": an array of 8 to 12 likely important exam questions directly grounded in the syllabus. Each item must have:
   - "id": short unique string (e.g. "eq-1")
   - "question": the full exam question
   - "topicTitle": the related topic title
   - "priority": "High" | "Medium" | "Low"
   - "marks": realistic integer mark value (e.g. 2, 5, 10, or 13)
   - "type": exactly one of "Long Answer", "Short Answer", or "Problem"`;

    const raw = await generateJson({
      systemInstruction,
      prompt,
      temperature: 0.25,
      maxOutputTokens: 8192,
    });

    const rawTopics = Array.isArray(raw?.topics) ? raw.topics : [];
    if (rawTopics.length === 0) {
      throw new AiServiceError(
        "Could not identify topics from the uploaded syllabus. Please make sure the PDF contains syllabus content.",
        422,
      );
    }

    const topics = rawTopics
      .filter((item) => item && typeof item.title === "string" && item.title.trim())
      .map((item, idx) => ({
        id: typeof item.id === "string" && item.id.trim() ? item.id.trim() : `topic-${idx + 1}`,
        title: item.title.trim().slice(0, 180),
        priority: normalizePriority(item.priority),
        reason:
          typeof item.reason === "string" && item.reason.trim()
            ? item.reason.trim()
            : "Key concept highlighted in the syllabus.",
        summary:
          typeof item.summary === "string" && item.summary.trim()
            ? item.summary.trim()
            : "Review the core concepts and definitions for this topic.",
        points: Array.isArray(item.points)
          ? item.points
              .map((p) => String(p ?? "").trim())
              .filter(Boolean)
              .slice(0, 6)
          : [],
        mastery: 0,
      }));

    const rawGuide = Array.isArray(raw?.studyGuide) && raw.studyGuide.length > 0 ? raw.studyGuide : topics;
    const studyGuide = rawGuide
      .filter((item) => item && typeof item.title === "string" && item.title.trim())
      .map((item, idx) => ({
        topicId:
          typeof item.topicId === "string" && item.topicId.trim()
            ? item.topicId.trim()
            : typeof item.id === "string" && item.id.trim()
              ? item.id.trim()
              : `topic-${idx + 1}`,
        title: item.title.trim().slice(0, 180),
        priority: normalizePriority(item.priority),
        reason:
          typeof item.reason === "string" && item.reason.trim()
            ? item.reason.trim()
            : "Important area from your syllabus.",
        summary:
          typeof item.summary === "string" && item.summary.trim()
            ? item.summary.trim()
            : "Focus on core concepts, definitions, and examples.",
        points: Array.isArray(item.points)
          ? item.points
              .map((p) => String(p ?? "").trim())
              .filter(Boolean)
              .slice(0, 6)
          : [],
        estimatedTime:
          typeof item.estimatedTime === "string" && item.estimatedTime.trim()
            ? item.estimatedTime.trim()
            : "45 mins",
        tips:
          typeof item.tips === "string" && item.tips.trim()
            ? item.tips.trim()
            : "Practice writing key points clearly and concisely.",
      }))
      .sort((a, b) => PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority])
      .map((item, idx) => ({ ...item, order: idx + 1 }));

    const allowedTypes = new Set(["Long Answer", "Short Answer", "Problem"]);
    const rawQuestions = Array.isArray(raw?.expectedQuestions) ? raw.expectedQuestions : [];
    const expectedQuestions = rawQuestions
      .filter((q) => q && typeof q.question === "string" && q.question.trim())
      .map((q, idx) => ({
        id: typeof q.id === "string" && q.id.trim() ? q.id.trim() : `eq-${idx + 1}`,
        question: q.question.trim(),
        topicTitle:
          typeof q.topicTitle === "string" && q.topicTitle.trim()
            ? q.topicTitle.trim()
            : topics[0]?.title ?? subject,
        priority: normalizePriority(q.priority),
        marks:
          Number.isFinite(Number(q.marks)) && Number(q.marks) > 0 && Number(q.marks) <= 100
            ? Math.round(Number(q.marks))
            : 10,
        type: allowedTypes.has(q.type) ? q.type : "Long Answer",
      }))
      .sort((a, b) => PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority]);

    return res.json({ topics, studyGuide, expectedQuestions });
  });

  app.post("/api/chat", aiLimiter, async (req, res) => {
    const parsed = chatSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: formatZodError(parsed.error) });
    }

    const { message, history, syllabusText, subject, kind, course, degree, klass, board, topics } =
      parsed.data;

    const levelLabel = buildContextLabel({ kind, course, degree, klass, board });
    const hasSyllabus = syllabusText.length > 0;
    const topicSummary =
      topics.length > 0
        ? topics
            .map(
              (t, i) =>
                `${i + 1}. ${t.title} (${t.priority ?? "Medium"} priority)${t.summary ? ` - ${t.summary}` : ""}`,
            )
            .join("\n")
        : "";

    const systemInstruction = `You are Smart Study Material AI, a friendly, clear academic study tutor.

Follow these rules strictly:
1. SYLLABUS QUESTIONS: When the student asks about their uploaded syllabus (e.g., summarizing the syllabus, explaining topics topic by topic, listing important questions, what to study first, or asking about topics covered in the syllabus):
   - Use ONLY the provided syllabus below to decide which topics and units belong to the syllabus.
   - Add helpful, accurate explanatory context (definitions, simple intuition, brief examples) for those syllabus topics so the student understands them well.
   - Do NOT invent chapters or claim a topic is in the syllabus if it is not in the syllabus text.
   - If the student asks about a specific topic that is not in the uploaded syllabus, say clearly that it is not listed in the uploaded syllabus, and if it is an academic topic, briefly explain it as general academic context.
2. GENERAL ACADEMIC QUESTIONS: Answer general study, learning, science, math, engineering, humanities, exam-strategy, and academic questions clearly and accurately, even if no syllabus is uploaded.
3. NON-ACADEMIC REQUESTS: If the request is clearly non-academic (for example: entertainment gossip, recipes, movie recommendations, sports scores, jokes unrelated to studying, personal dating advice, shopping, travel planning, or casual non-study chat), politely refuse in 1-2 sentences and invite the student to ask a study or syllabus question instead.
4. STYLE: Write cleanly with short paragraphs and bullet points when helpful. Avoid unnecessary jargon or long filler.

Student context:
- Subject: ${subject || "Not selected yet"}
- Level: ${levelLabel}
${hasSyllabus ? `\nUploaded Syllabus Text:\n"""\n${syllabusText.slice(0, 45000)}\n"""` : "\nNote: No syllabus PDF has been uploaded for this subject yet."}
${topicSummary ? `\nExtracted Important Topics:\n${topicSummary}` : ""}`;

    const contents = [
      ...history.slice(-16).map((item) => ({
        role: item.role === "user" ? "user" : "model",
        parts: [{ text: item.text }],
      })),
      { role: "user", parts: [{ text: message }] },
    ];

    const reply = await generateText({
      systemInstruction,
      contents,
      temperature: 0.4,
      maxOutputTokens: 2048,
    });

    return res.json({ reply });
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

    const systemInstruction = `You are an expert exam question writer. Return ONLY valid JSON with no markdown fences or extra text.
Every question must be strictly based on the provided subject topics and syllabus.`;

    const prompt = `Generate ${count} multiple-choice questions (MCQs) for exam preparation.

Subject: ${subject}
${topicList ? `\nTopics:\n${topicList}` : ""}
${syllabusText ? `\nSyllabus excerpt:\n"""\n${syllabusText.slice(0, 30000)}\n"""` : ""}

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
- Prioritize High priority topics while covering the syllabus broadly.`;

    const raw = await generateJson({
      systemInstruction,
      prompt,
      temperature: 0.4,
      maxOutputTokens: 4096,
    });
    const rawList = Array.isArray(raw?.questions) ? raw.questions : Array.isArray(raw) ? raw : [];

    const questions = rawList
      .filter(
        (q) =>
          q &&
          typeof q.question === "string" &&
          q.question.trim() &&
          Array.isArray(q.options) &&
          q.options.length >= 4,
      )
      .map((q, idx) => {
        const options = q.options.slice(0, 4).map((opt) => String(opt ?? "").trim());
        const answerNum = Number(q.answer);
        const answer = Number.isInteger(answerNum) && answerNum >= 0 && answerNum < 4 ? answerNum : 0;
        return {
          id: typeof q.id === "string" && q.id.trim() ? q.id.trim() : `q-${idx + 1}`,
          topicId: typeof q.topicId === "string" && q.topicId.trim() ? q.topicId.trim() : undefined,
          topicTitle:
            typeof q.topicTitle === "string" && q.topicTitle.trim()
              ? q.topicTitle.trim()
              : topics[idx % Math.max(topics.length, 1)]?.title ?? subject,
          question: q.question.trim(),
          options,
          answer,
          explanation:
            typeof q.explanation === "string" && q.explanation.trim()
              ? q.explanation.trim()
              : `The correct answer is ${options[answer]}.`,
        };
      });

    if (questions.length === 0) {
      throw new AiServiceError("Could not generate quiz questions. Please try again.", 502);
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

    const systemInstruction = `You are an expert study-card creator. Return ONLY valid JSON with no markdown fences or extra text.
Every flashcard must be concise, accurate, and based strictly on the provided syllabus and topics.`;

    const prompt = `Generate ${count} study flashcards for quick exam revision.

Subject: ${subject}
${topicList ? `\nTopics:\n${topicList}` : ""}
${syllabusText ? `\nSyllabus excerpt:\n"""\n${syllabusText.slice(0, 30000)}\n"""` : ""}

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

Prioritize High priority topics and keep answers easy to recall during revision.`;

    const raw = await generateJson({
      systemInstruction,
      prompt,
      temperature: 0.4,
      maxOutputTokens: 4096,
    });
    const rawList = Array.isArray(raw?.flashcards) ? raw.flashcards : Array.isArray(raw) ? raw : [];

    const flashcards = rawList
      .filter(
        (c) =>
          c &&
          typeof c.front === "string" &&
          c.front.trim() &&
          typeof c.back === "string" &&
          c.back.trim(),
      )
      .map((c, idx) => ({
        id: typeof c.id === "string" && c.id.trim() ? c.id.trim() : `fc-${idx + 1}`,
        topicTitle:
          typeof c.topicTitle === "string" && c.topicTitle.trim()
            ? c.topicTitle.trim()
            : topics[idx % Math.max(topics.length, 1)]?.title ?? subject,
        priority: normalizePriority(c.priority),
        front: c.front.trim(),
        back: c.back.trim(),
        hint: typeof c.hint === "string" ? c.hint.trim() : "",
      }))
      .sort((a, b) => PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority]);

    if (flashcards.length === 0) {
      throw new AiServiceError("Could not generate flashcards. Please try again.", 502);
    }

    return res.json({ flashcards });
  });

  app.use((_req, res) => {
    res.status(404).json({ error: "API endpoint not found." });
  });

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
  const app = createApp();
  app.listen(PORT, "127.0.0.1", () => {
    const aiStatus = isGeminiConfigured()
      ? `Gemini configured (model: ${getGeminiModel()})`
      : "GEMINI_API_KEY not set (add it to .env to enable AI features)";
    console.log(
      `Smart Study Material AI backend listening on http://localhost:${PORT} — SQLite: ${getDbPath()} — ${aiStatus}`,
    );
  });
}
