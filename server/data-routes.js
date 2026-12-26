import crypto from "node:crypto";
import express from "express";

import { combineGeneratedFileMaterials, normalizeKey } from "./chunking.js";
import { computeExamDate, computeRemainingDays, getDb, safeJsonParse } from "./db.js";
import { combineSubjectSources } from "./subject-files.js";
import {
  answerTopicQuestionSchema,
  appendChatMessageSchema,
  createChatSchema,
  createPaperSchema,
  createSubjectSchema,
  formatZodError,
  profileSchema,
  quizAttemptSchema,
  safeId,
  safeTopicId,
  updateChatSchema,
  updateSubjectFileMaterialSchema,
  updateSubjectSchema,
} from "./validate.js";

const DEFAULT_PROFILE = {
  name: "Student",
  dob: "",
  isStudent: true,
  kind: "college",
  institution: "",
  degree: "",
  course: "",
  klass: "",
  board: "",
};

export function isProfileComplete(row) {
  if (!row) return false;
  if (!Boolean(row.is_student)) return true;
  if (row.kind === "school") {
    return Boolean(String(row.klass ?? "").trim() && String(row.board ?? "").trim());
  }
  return Boolean(String(row.degree ?? "").trim() && String(row.course ?? "").trim());
}

function mapProfileRow(row) {
  if (!row) return null;
  return {
    name: row.name,
    dob: row.dob ?? "",
    isStudent: Boolean(row.is_student),
    kind: row.kind === "school" ? "school" : "college",
    institution: row.institution ?? "",
    degree: row.degree ?? "",
    course: row.course ?? "",
    klass: row.klass ?? "",
    board: row.board ?? "",
  };
}

export const SUBJECT_FILE_SELECT_COLS = `id, subject_id, category, file_name, page_count, char_count, size, is_legacy,
  is_generated, topics_json, study_guide_json, expected_questions_json, quiz_json, flashcards_json,
  generated_at, created_at`;

export function mapSubjectFileRow(row) {
  return {
    id: row.id,
    subjectId: row.subject_id,
    category: row.category,
    fileName: row.file_name,
    pageCount: Number(row.page_count) || 1,
    charCount: Number(row.char_count) || 0,
    size: Number(row.size) || 0,
    isLegacy: Boolean(row.is_legacy),
    isGenerated: Boolean(row.is_generated),
    generatedAt: row.generated_at ?? null,
    topics: safeJsonParse(row.topics_json ?? "[]", []),
    studyGuide: safeJsonParse(row.study_guide_json ?? "[]", []),
    expectedQuestions: safeJsonParse(row.expected_questions_json ?? "[]", []),
    quiz: safeJsonParse(row.quiz_json ?? "[]", []),
    flashcards: safeJsonParse(row.flashcards_json ?? "[]", []),
    createdAt: row.created_at,
  };
}

export async function rebuildSubjectCombinedMaterial(
  db,
  userId,
  subjectId,
  { preserveLegacyIfEmpty = false } = {},
) {
  const subjectRow = await db.get(
    "SELECT * FROM subjects WHERE id = ? AND user_id = ?",
    subjectId,
    userId,
  );
  if (!subjectRow) return null;

  const allRows = await db.all(
    `SELECT id, category, file_name, extracted_text, is_legacy, is_generated,
            topics_json, study_guide_json, expected_questions_json, quiz_json, flashcards_json, created_at
     FROM subject_files
     WHERE user_id = ? AND subject_id = ?
     ORDER BY created_at ASC`,
    userId,
    subjectId,
  );

  const sources = allRows
    .map((r) => ({
      category: r.category,
      fileName: r.file_name,
      text: String(r.extracted_text ?? "").trim(),
    }))
    .filter((s) => s.text.length > 0);
  const { combinedText } = combineSubjectSources(sources);
  const syllabusRow = allRows.find((r) => r.category === "syllabus");
  const now = new Date().toISOString();

  const generatedRows = allRows.filter((r) => Boolean(r.is_generated));

  if (generatedRows.length > 0) {
    const existingTopics = safeJsonParse(subjectRow.topics_json, []);
    const generatedFiles = generatedRows.map((r) => ({
      id: r.id,
      fileName: r.file_name,
      category: r.category,
      topics: safeJsonParse(r.topics_json, []),
      studyGuide: safeJsonParse(r.study_guide_json, []),
      expectedQuestions: safeJsonParse(r.expected_questions_json, []),
      quiz: safeJsonParse(r.quiz_json, []),
      flashcards: safeJsonParse(r.flashcards_json, []),
    }));

    const combined = combineGeneratedFileMaterials(generatedFiles, {
      subject: subjectRow.name,
      existingTopics,
    });

    const nextFileName = syllabusRow?.file_name ?? subjectRow.file_name ?? null;
    await db.run(
      `UPDATE subjects
       SET file_name = ?, syllabus_text = ?,
           topics_json = ?, study_guide_json = ?, expected_questions_json = ?,
           quiz_json = ?, flashcards_json = ?, is_generated = 1, updated_at = ?
       WHERE id = ? AND user_id = ?`,
      nextFileName,
      combinedText,
      JSON.stringify(combined.topics),
      JSON.stringify(combined.studyGuide),
      JSON.stringify(combined.expectedQuestions),
      JSON.stringify(combined.quiz),
      JSON.stringify(combined.flashcards),
      now,
      subjectId,
      userId,
    );
  } else if (preserveLegacyIfEmpty && Boolean(subjectRow.is_generated)) {
    const nextFileName = syllabusRow?.file_name ?? subjectRow.file_name ?? null;
    await db.run(
      `UPDATE subjects
       SET file_name = ?, updated_at = ?
       WHERE id = ? AND user_id = ?`,
      nextFileName,
      now,
      subjectId,
      userId,
    );
  } else {
    const nextFileName = syllabusRow?.file_name ?? null;
    await db.run(
      `UPDATE subjects
       SET file_name = ?, syllabus_text = ?,
           topics_json = '[]', study_guide_json = '[]', expected_questions_json = '[]',
           quiz_json = '[]', flashcards_json = '[]', is_generated = 0, updated_at = ?
       WHERE id = ? AND user_id = ?`,
      nextFileName,
      combinedText,
      now,
      subjectId,
      userId,
    );
  }

  return getSubjectWithFiles(db, userId, subjectId);
}

export function mapSubjectRow(row, files = []) {
  const remaining = computeRemainingDays(row.exam_date, row.exam_in_days);
  const hasSyllabusFile = files.some((file) => file.category === "syllabus");
  const hasLegacySyllabus =
    !hasSyllabusFile &&
    Boolean(String(row.syllabus_text ?? "").trim() || String(row.file_name ?? "").trim());

  return {
    id: row.id,
    name: row.name,
    kind: row.kind === "school" ? "school" : "college",
    course: row.course ?? "",
    degree: row.degree ?? "",
    klass: row.klass ?? "",
    board: row.board ?? "",
    examInDays: remaining,
    examDate: row.exam_date,
    fileName: row.file_name ?? null,
    syllabusId: row.syllabus_id ?? undefined,
    syllabusText: row.syllabus_text ?? "",
    files,
    hasLegacySyllabus,
    topics: safeJsonParse(row.topics_json, []),
    studyGuide: safeJsonParse(row.study_guide_json, []),
    expectedQuestions: safeJsonParse(row.expected_questions_json, []),
    quiz: safeJsonParse(row.quiz_json, []),
    flashcards: safeJsonParse(row.flashcards_json, []),
    isGenerated: Boolean(row.is_generated),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function getSubjectFilesMap(db, userId) {
  const rows = await db.all(
    `SELECT ${SUBJECT_FILE_SELECT_COLS}
     FROM subject_files
     WHERE user_id = ?
     ORDER BY created_at ASC`,
    userId,
  );
  const map = new Map();
  for (const row of rows) {
    const file = mapSubjectFileRow(row);
    const list = map.get(file.subjectId) ?? [];
    list.push(file);
    map.set(file.subjectId, list);
  }
  return map;
}

export async function getSubjectFilesForUser(db, userId, subjectId) {
  const rows = await db.all(
    `SELECT ${SUBJECT_FILE_SELECT_COLS}
     FROM subject_files
     WHERE user_id = ? AND subject_id = ?
     ORDER BY created_at ASC`,
    userId,
    subjectId,
  );
  return rows.map(mapSubjectFileRow);
}

export async function getSubjectWithFiles(db, userId, subjectId) {
  const row = await db.get(
    "SELECT * FROM subjects WHERE id = ? AND user_id = ?",
    subjectId,
    userId,
  );
  if (!row) return null;
  const files = await getSubjectFilesForUser(db, userId, subjectId);
  return mapSubjectRow(row, files);
}

function mapChatRow(row) {
  return {
    id: row.id,
    title: row.title,
    subjectId: row.subject_id ?? null,
    messages: safeJsonParse(row.messages_json, []),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapPaperRow(row) {
  return {
    id: row.id,
    subjectId: row.subject_id ?? "general",
    name: row.name,
    text: row.text ?? "",
    pageCount: Number(row.page_count) || 1,
    size: Number(row.size) || 0,
    uploadedAt: row.uploaded_at,
  };
}

function mapQuizAttemptRow(row) {
  return {
    id: row.id,
    subjectId: row.subject_id,
    percent: Number(row.percent) || 0,
    correct: Number(row.correct) || 0,
    total: Number(row.total) || 0,
    topicResults: safeJsonParse(row.topic_results_json, []),
    createdAt: row.created_at,
  };
}

async function ensureUserOwnsSubject(db, userId, subjectId) {
  return db.get("SELECT id FROM subjects WHERE id = ? AND user_id = ?", subjectId, userId);
}

export async function getUserBootstrapData(userId) {
  const db = getDb();

  const profileRow = await db.get(
    "SELECT name, dob, is_student, kind, institution, degree, course, klass, board FROM profiles WHERE user_id = ?",
    userId,
  );
  const mappedProfile = mapProfileRow(profileRow);

  const subjectFilesMap = await getSubjectFilesMap(db, userId);
  const subjectRows = await db.all(
    "SELECT * FROM subjects WHERE user_id = ? ORDER BY created_at DESC",
    userId,
  );
  const subjects = subjectRows.map((row) =>
    mapSubjectRow(row, subjectFilesMap.get(row.id) ?? []),
  );

  const completedRows = await db.all(
    "SELECT subject_id, topic_id FROM completed_topics WHERE user_id = ?",
    userId,
  );
  const completed = {};
  for (const row of completedRows) {
    if (!completed[row.subject_id]) completed[row.subject_id] = [];
    completed[row.subject_id].push(row.topic_id);
  }

  const attemptRows = await db.all(
    "SELECT * FROM quiz_attempts WHERE user_id = ? ORDER BY created_at ASC",
    userId,
  );
  const quizAttempts = {};
  const quizScores = {};
  for (const row of attemptRows) {
    const attempt = mapQuizAttemptRow(row);
    if (!quizAttempts[attempt.subjectId]) quizAttempts[attempt.subjectId] = [];
    quizAttempts[attempt.subjectId].push(attempt);
    if (!quizScores[attempt.subjectId]) quizScores[attempt.subjectId] = [];
    quizScores[attempt.subjectId].push(attempt.percent);
  }

  const chatRows = await db.all(
    "SELECT * FROM chats WHERE user_id = ? ORDER BY updated_at DESC",
    userId,
  );
  const chats = chatRows.map(mapChatRow);

  const paperRows = await db.all(
    "SELECT * FROM papers WHERE user_id = ? ORDER BY created_at DESC",
    userId,
  );
  const papers = paperRows.map(mapPaperRow);

  return {
    profile: mappedProfile ?? DEFAULT_PROFILE,
    profileSaved: Boolean(mappedProfile),
    profileCompleted: isProfileComplete(profileRow),
    subjects,
    completed,
    quizAttempts,
    quizScores,
    chats,
    papers,
  };
}

export function createDataRouter() {
  const router = express.Router();

  // Bootstrap all saved state for the authenticated user
  router.get("/bootstrap", async (req, res) => {
    const data = await getUserBootstrapData(req.user.id);
    return res.json({
      user: { id: req.user.id, email: req.user.email },
      ...data,
    });
  });

  // Profile
  router.get("/profile", async (req, res) => {
    const db = getDb();
    const row = await db.get(
      "SELECT name, dob, is_student, kind, institution, degree, course, klass, board FROM profiles WHERE user_id = ?",
      req.user.id,
    );
    const profile = mapProfileRow(row);
    return res.json({
      profile: profile ?? DEFAULT_PROFILE,
      profileSaved: Boolean(profile),
      profileCompleted: isProfileComplete(row),
    });
  });

  router.put("/profile", async (req, res) => {
    const parsed = profileSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: formatZodError(parsed.error) });
    }

    const { name, dob, isStudent, kind, institution, degree, course, klass, board } = parsed.data;
    const savedKind = isStudent ? kind : "college";
    const savedInstitution = isStudent ? institution : "";
    const savedDegree = isStudent && savedKind === "college" ? degree : "";
    const savedCourse = isStudent && savedKind === "college" ? course : "";
    const savedKlass = isStudent && savedKind === "school" ? klass : "";
    const savedBoard = isStudent && savedKind === "school" ? board : "";
    const now = new Date().toISOString();

    const db = getDb();
    await db.run(
      `INSERT INTO profiles (
         user_id, name, dob, is_student, kind, institution,
         degree, course, klass, board, updated_at
       )
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET
         name = excluded.name,
         dob = excluded.dob,
         is_student = excluded.is_student,
         kind = excluded.kind,
         institution = excluded.institution,
         degree = excluded.degree,
         course = excluded.course,
         klass = excluded.klass,
         board = excluded.board,
         updated_at = excluded.updated_at`,
      req.user.id,
      name,
      dob,
      isStudent ? 1 : 0,
      savedKind,
      savedInstitution,
      savedDegree,
      savedCourse,
      savedKlass,
      savedBoard,
      now,
    );

    return res.json({
      profile: {
        name,
        dob,
        isStudent,
        kind: savedKind,
        institution: savedInstitution,
        degree: savedDegree,
        course: savedCourse,
        klass: savedKlass,
        board: savedBoard,
      },
      profileSaved: true,
      profileCompleted: true,
    });
  });

  // Subjects
  router.get("/subjects", async (req, res) => {
    const db = getDb();
    const subjectFilesMap = await getSubjectFilesMap(db, req.user.id);
    const rows = await db.all(
      "SELECT * FROM subjects WHERE user_id = ? ORDER BY created_at DESC",
      req.user.id,
    );
    return res.json({
      subjects: rows.map((row) => mapSubjectRow(row, subjectFilesMap.get(row.id) ?? [])),
    });
  });

  router.get("/subjects/:id", async (req, res) => {
    const db = getDb();
    const subject = await getSubjectWithFiles(db, req.user.id, req.params.id);
    if (!subject) {
      return res.status(404).json({ error: "Subject not found." });
    }
    return res.json({ subject });
  });

  // Subject uploaded files (syllabus, notes, textbook)
  router.get("/subjects/:id/files", async (req, res) => {
    const db = getDb();
    if (!(await ensureUserOwnsSubject(db, req.user.id, req.params.id))) {
      return res.status(404).json({ error: "Subject not found." });
    }
    const files = await getSubjectFilesForUser(db, req.user.id, req.params.id);
    return res.json({ files });
  });

  router.get("/subjects/:id/files/:fileId/material", async (req, res) => {
    const db = getDb();
    if (!(await ensureUserOwnsSubject(db, req.user.id, req.params.id))) {
      return res.status(404).json({ error: "Subject not found." });
    }
    const fileRow = await db.get(
      `SELECT ${SUBJECT_FILE_SELECT_COLS}
       FROM subject_files
       WHERE id = ? AND subject_id = ? AND user_id = ?`,
      req.params.fileId,
      req.params.id,
      req.user.id,
    );
    if (!fileRow) {
      return res.status(404).json({ error: "File not found." });
    }
    return res.json({ file: mapSubjectFileRow(fileRow) });
  });

  router.patch("/subjects/:id/files/:fileId", async (req, res) => {
    const parsed = updateSubjectFileMaterialSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: formatZodError(parsed.error) });
    }

    const db = getDb();
    if (!(await ensureUserOwnsSubject(db, req.user.id, req.params.id))) {
      return res.status(404).json({ error: "Subject not found." });
    }

    const fileRow = await db.get(
      "SELECT id FROM subject_files WHERE id = ? AND subject_id = ? AND user_id = ?",
      req.params.fileId,
      req.params.id,
      req.user.id,
    );
    if (!fileRow) {
      return res.status(404).json({ error: "File not found." });
    }

    const fields = [];
    const values = [];
    if (parsed.data.quiz !== undefined) {
      fields.push("quiz_json = ?");
      values.push(JSON.stringify(parsed.data.quiz));
    }
    if (parsed.data.flashcards !== undefined) {
      fields.push("flashcards_json = ?");
      values.push(JSON.stringify(parsed.data.flashcards));
    }
    values.push(req.params.fileId, req.params.id, req.user.id);

    await db.run(
      `UPDATE subject_files SET ${fields.join(", ")} WHERE id = ? AND subject_id = ? AND user_id = ?`,
      ...values,
    );

    const subject = await rebuildSubjectCombinedMaterial(db, req.user.id, req.params.id, {
      preserveLegacyIfEmpty: true,
    });
    const updatedRow = await db.get(
      `SELECT ${SUBJECT_FILE_SELECT_COLS}
       FROM subject_files
       WHERE id = ? AND subject_id = ? AND user_id = ?`,
      req.params.fileId,
      req.params.id,
      req.user.id,
    );

    return res.json({ file: mapSubjectFileRow(updatedRow), subject });
  });

  router.delete("/subjects/:id/files/:fileId", async (req, res) => {
    const db = getDb();
    const subjectRow = await db.get(
      "SELECT * FROM subjects WHERE id = ? AND user_id = ?",
      req.params.id,
      req.user.id,
    );
    if (!subjectRow) {
      return res.status(404).json({ error: "Subject not found." });
    }

    const fileRow = await db.get(
      "SELECT id, category, file_name, is_legacy, is_generated FROM subject_files WHERE id = ? AND subject_id = ? AND user_id = ?",
      req.params.fileId,
      req.params.id,
      req.user.id,
    );
    if (!fileRow) {
      return res.status(404).json({ error: "File not found." });
    }

    await db.run(
      "DELETE FROM subject_files WHERE id = ? AND subject_id = ? AND user_id = ?",
      req.params.fileId,
      req.params.id,
      req.user.id,
    );

    // Rebuild the subject's combined material from remaining generated files.
    // Preserve legacy subject material only when deleting an ungenerated non-legacy file.
    const preserveLegacyIfEmpty = !fileRow.is_generated && !fileRow.is_legacy;
    const subject = await rebuildSubjectCombinedMaterial(db, req.user.id, req.params.id, {
      preserveLegacyIfEmpty,
    });

    return res.json({ ok: true, id: req.params.fileId, subject });
  });

  router.post("/subjects", async (req, res) => {
    const parsed = createSubjectSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: formatZodError(parsed.error) });
    }

    const data = parsed.data;
    const db = getDb();
    const now = new Date().toISOString();
    const examDate = computeExamDate(data.examInDays);

    let id = data.id || `sub-${crypto.randomUUID()}`;
    const existing = await db.get("SELECT id FROM subjects WHERE id = ?", id);
    if (existing) {
      id = `sub-${crypto.randomUUID()}`;
    }

    await db.run(
      `INSERT INTO subjects (
        id, user_id, name, kind, course, degree, klass, board,
        exam_in_days, exam_date, file_name, syllabus_id, syllabus_text,
        topics_json, study_guide_json, expected_questions_json,
        quiz_json, flashcards_json, is_generated, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      req.user.id,
      data.name,
      data.kind,
      data.course,
      data.degree,
      data.klass,
      data.board,
      data.examInDays,
      examDate,
      data.fileName,
      data.syllabusId,
      data.syllabusText,
      JSON.stringify(data.topics),
      JSON.stringify(data.studyGuide),
      JSON.stringify(data.expectedQuestions),
      JSON.stringify(data.quiz),
      JSON.stringify(data.flashcards),
      data.isGenerated ? 1 : 0,
      now,
      now,
    );

    const created = await getSubjectWithFiles(db, req.user.id, id);
    return res.status(201).json({ subject: created });
  });

  router.patch("/subjects/:id", async (req, res) => {
    const parsed = updateSubjectSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: formatZodError(parsed.error) });
    }

    const db = getDb();
    const existing = await db.get(
      "SELECT * FROM subjects WHERE id = ? AND user_id = ?",
      req.params.id,
      req.user.id,
    );
    if (!existing) {
      return res.status(404).json({ error: "Subject not found." });
    }

    const patch = parsed.data;
    const fields = [];
    const values = [];

    if (patch.name !== undefined) {
      fields.push("name = ?");
      values.push(patch.name);
    }
    if (patch.examInDays !== undefined) {
      fields.push("exam_in_days = ?");
      values.push(patch.examInDays);
      fields.push("exam_date = ?");
      values.push(computeExamDate(patch.examInDays));
    }
    if (patch.fileName !== undefined) {
      fields.push("file_name = ?");
      values.push(patch.fileName);
    }
    if (patch.syllabusText !== undefined) {
      fields.push("syllabus_text = ?");
      values.push(patch.syllabusText);
    }
    if (patch.topics !== undefined) {
      fields.push("topics_json = ?");
      values.push(JSON.stringify(patch.topics));
    }
    if (patch.studyGuide !== undefined) {
      fields.push("study_guide_json = ?");
      values.push(JSON.stringify(patch.studyGuide));
    }
    if (patch.expectedQuestions !== undefined) {
      fields.push("expected_questions_json = ?");
      values.push(JSON.stringify(patch.expectedQuestions));
    }
    if (patch.quiz !== undefined) {
      fields.push("quiz_json = ?");
      values.push(JSON.stringify(patch.quiz));
    }
    if (patch.flashcards !== undefined) {
      fields.push("flashcards_json = ?");
      values.push(JSON.stringify(patch.flashcards));
    }

    fields.push("updated_at = ?");
    values.push(new Date().toISOString());
    values.push(req.params.id, req.user.id);

    await db.run(`UPDATE subjects SET ${fields.join(", ")} WHERE id = ? AND user_id = ?`, ...values);

    const updated = await getSubjectWithFiles(db, req.user.id, req.params.id);
    return res.json({ subject: updated });
  });

  router.delete("/subjects/:id", async (req, res) => {
    const db = getDb();
    const result = await db.run(
      "DELETE FROM subjects WHERE id = ? AND user_id = ?",
      req.params.id,
      req.user.id,
    );

    if (result.changes === 0) {
      return res.status(404).json({ error: "Subject not found." });
    }
    return res.json({ ok: true, id: req.params.id });
  });

  // Manual topic completion is disabled; topics are completed automatically via check questions
  router.put("/subjects/:id/completed", async (req, res) => {
    const db = getDb();
    if (!(await ensureUserOwnsSubject(db, req.user.id, req.params.id))) {
      return res.status(404).json({ error: "Subject not found." });
    }
    return res.status(403).json({
      error: "Topics are marked completed automatically when you answer a check question correctly.",
    });
  });

  // Verify a topic check-question answer server-side and auto-complete the topic if correct
  router.post("/subjects/:id/topics/:topicId/answer", async (req, res) => {
    const subjectIdParsed = safeId.safeParse(req.params.id);
    const topicIdParsed = safeTopicId.safeParse(req.params.topicId);
    if (!subjectIdParsed.success || !topicIdParsed.success) {
      return res.status(400).json({ error: "Invalid subject or topic ID." });
    }

    const parsed = answerTopicQuestionSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: formatZodError(parsed.error) });
    }

    const subjectId = subjectIdParsed.data;
    const topicId = topicIdParsed.data;
    const { questionId, selectedIndex, fileId } = parsed.data;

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

    let candidateTopics = [];
    let candidateGuide = [];
    if (fileId) {
      const fileRow = await db.get(
        `SELECT topics_json, study_guide_json
         FROM subject_files
         WHERE id = ? AND subject_id = ? AND user_id = ?`,
        fileId,
        subjectId,
        req.user.id,
      );
      if (!fileRow) {
        return res.status(404).json({ error: "File not found." });
      }
      candidateTopics = safeJsonParse(fileRow.topics_json, []);
      candidateGuide = safeJsonParse(fileRow.study_guide_json, []);
    }

    const findTopicEntry = (guideList, topicList) => {
      const g = guideList.find((item) => item && item.topicId === topicId);
      const t = topicList.find((item) => item && item.id === topicId);
      return { g, t };
    };

    let found = fileId
      ? findTopicEntry(candidateGuide, candidateTopics)
      : findTopicEntry(subjectGuide, subjectTopics);
    if (!found.g && !found.t) {
      found = findTopicEntry(subjectGuide, subjectTopics);
    }

    const topicEntry = found.g || found.t;
    if (!topicEntry) {
      return res.status(404).json({ error: "Topic not found." });
    }

    const checkQuestions =
      Array.isArray(found.g?.checkQuestions) && found.g.checkQuestions.length > 0
        ? found.g.checkQuestions
        : Array.isArray(found.t?.checkQuestions)
          ? found.t.checkQuestions
          : [];

    const question = checkQuestions.find((q) => q && q.id === questionId);
    if (!question || !Array.isArray(question.options)) {
      return res.status(404).json({ error: "Question not found for this topic." });
    }

    if (selectedIndex < 0 || selectedIndex >= question.options.length) {
      return res.status(400).json({ error: "Selected option is invalid." });
    }

    const correct = selectedIndex === Number(question.answer);
    const topicTitleKey = normalizeKey(topicEntry.title);

    // Ensure the topic completion is recorded for this exact topicId AND any matching combined topic ID
    const targetIds = new Set([topicId]);
    if (topicTitleKey) {
      for (const st of subjectTopics) {
        if (st && st.id && normalizeKey(st.title) === topicTitleKey) {
          targetIds.add(st.id);
        }
      }
    }

    const existingBefore = await db.get(
      "SELECT 1 FROM completed_topics WHERE user_id = ? AND subject_id = ? AND topic_id = ?",
      req.user.id,
      subjectId,
      topicId,
    );

    const now = new Date().toISOString();
    let newlyCompleted = false;

    if (correct) {
      for (const idToMark of targetIds) {
        const info = await db.run(
          `INSERT OR IGNORE INTO completed_topics (user_id, subject_id, topic_id, completed_at)
           VALUES (?, ?, ?, ?)`,
          req.user.id,
          subjectId,
          idToMark,
          now,
        );
        if (idToMark === topicId && info.changes > 0) {
          newlyCompleted = true;
        }
      }
    }

    const rows = await db.all(
      "SELECT topic_id FROM completed_topics WHERE user_id = ? AND subject_id = ?",
      req.user.id,
      subjectId,
    );

    return res.json({
      correct,
      newlyCompleted,
      alreadyCompleted: Boolean(existingBefore),
      correctIndex: Number(question.answer),
      explanation: String(question.explanation ?? ""),
      subjectId,
      topicId,
      completedTopicIds: rows.map((row) => row.topic_id),
    });
  });

  // Quiz attempts & scores
  router.post("/subjects/:id/quiz-attempts", async (req, res) => {
    const parsed = quizAttemptSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: formatZodError(parsed.error) });
    }

    const db = getDb();
    if (!(await ensureUserOwnsSubject(db, req.user.id, req.params.id))) {
      return res.status(404).json({ error: "Subject not found." });
    }

    const { percent, correct, total, topicResults } = parsed.data;
    const safeCorrect = Math.min(correct, total);
    const id = `qa-${crypto.randomUUID()}`;
    const now = new Date().toISOString();

    await db.run(
      `INSERT INTO quiz_attempts (id, user_id, subject_id, percent, correct, total, topic_results_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      req.user.id,
      req.params.id,
      percent,
      safeCorrect,
      total,
      JSON.stringify(topicResults),
      now,
    );

    const created = await db.get(
      "SELECT * FROM quiz_attempts WHERE id = ? AND user_id = ?",
      id,
      req.user.id,
    );
    return res.status(201).json({ attempt: mapQuizAttemptRow(created) });
  });

  // Chats (per subject)
  router.get("/chats", async (req, res) => {
    const db = getDb();
    const subjectId =
      typeof req.query.subjectId === "string" && req.query.subjectId.trim()
        ? req.query.subjectId.trim()
        : null;

    const rows = subjectId
      ? await db.all(
          "SELECT * FROM chats WHERE user_id = ? AND subject_id = ? ORDER BY updated_at DESC",
          req.user.id,
          subjectId,
        )
      : await db.all(
          "SELECT * FROM chats WHERE user_id = ? ORDER BY updated_at DESC",
          req.user.id,
        );

    return res.json({ chats: rows.map(mapChatRow) });
  });

  router.post("/chats", async (req, res) => {
    const parsed = createChatSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: formatZodError(parsed.error) });
    }

    const db = getDb();
    const { subjectId, title, messages } = parsed.data;

    if (subjectId && !(await ensureUserOwnsSubject(db, req.user.id, subjectId))) {
      return res.status(404).json({ error: "Subject not found." });
    }

    let id = parsed.data.id || `chat-${crypto.randomUUID()}`;
    const existing = await db.get("SELECT id FROM chats WHERE id = ?", id);
    if (existing) {
      id = `chat-${crypto.randomUUID()}`;
    }

    const normalizedMessages = messages.map((m) => ({
      role: m.role === "user" ? "user" : "ai",
      text: m.text,
      ...(m.role !== "user" && m.provider ? { provider: m.provider } : {}),
    }));
    const now = new Date().toISOString();

    await db.run(
      `INSERT INTO chats (id, user_id, subject_id, title, messages_json, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      id,
      req.user.id,
      subjectId,
      title,
      JSON.stringify(normalizedMessages),
      now,
      now,
    );

    const created = await db.get(
      "SELECT * FROM chats WHERE id = ? AND user_id = ?",
      id,
      req.user.id,
    );
    return res.status(201).json({ chat: mapChatRow(created) });
  });

  router.patch("/chats/:id", async (req, res) => {
    const parsed = updateChatSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: formatZodError(parsed.error) });
    }

    const db = getDb();
    const existing = await db.get(
      "SELECT * FROM chats WHERE id = ? AND user_id = ?",
      req.params.id,
      req.user.id,
    );
    if (!existing) {
      return res.status(404).json({ error: "Chat not found." });
    }

    const fields = [];
    const values = [];
    if (parsed.data.title !== undefined) {
      fields.push("title = ?");
      values.push(parsed.data.title);
    }
    if (parsed.data.messages !== undefined) {
      const normalizedMessages = parsed.data.messages.map((m) => ({
        role: m.role === "user" ? "user" : "ai",
        text: m.text,
        ...(m.role !== "user" && m.provider ? { provider: m.provider } : {}),
      }));
      fields.push("messages_json = ?");
      values.push(JSON.stringify(normalizedMessages));
    }
    fields.push("updated_at = ?");
    values.push(new Date().toISOString());
    values.push(req.params.id, req.user.id);

    await db.run(`UPDATE chats SET ${fields.join(", ")} WHERE id = ? AND user_id = ?`, ...values);

    const updated = await db.get(
      "SELECT * FROM chats WHERE id = ? AND user_id = ?",
      req.params.id,
      req.user.id,
    );
    return res.json({ chat: mapChatRow(updated) });
  });

  router.post("/chats/:id/messages", async (req, res) => {
    const parsed = appendChatMessageSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: formatZodError(parsed.error) });
    }

    const db = getDb();
    const existing = await db.get(
      "SELECT * FROM chats WHERE id = ? AND user_id = ?",
      req.params.id,
      req.user.id,
    );
    if (!existing) {
      return res.status(404).json({ error: "Chat not found." });
    }

    const currentMessages = safeJsonParse(existing.messages_json, []);
    const nextMessage = {
      role: parsed.data.role === "user" ? "user" : "ai",
      text: parsed.data.text,
      ...(parsed.data.role !== "user" && parsed.data.provider
        ? { provider: parsed.data.provider }
        : {}),
    };
    const nextMessages = [...currentMessages, nextMessage].slice(-200);
    const now = new Date().toISOString();

    await db.run(
      "UPDATE chats SET messages_json = ?, updated_at = ? WHERE id = ? AND user_id = ?",
      JSON.stringify(nextMessages),
      now,
      req.params.id,
      req.user.id,
    );

    const updated = await db.get(
      "SELECT * FROM chats WHERE id = ? AND user_id = ?",
      req.params.id,
      req.user.id,
    );
    return res.json({ chat: mapChatRow(updated) });
  });

  router.delete("/chats/:id", async (req, res) => {
    const db = getDb();
    const result = await db.run(
      "DELETE FROM chats WHERE id = ? AND user_id = ?",
      req.params.id,
      req.user.id,
    );
    if (result.changes === 0) {
      return res.status(404).json({ error: "Chat not found." });
    }
    return res.json({ ok: true, id: req.params.id });
  });

  // Uploaded previous-year papers
  router.get("/papers", async (req, res) => {
    const db = getDb();
    const rows = await db.all(
      "SELECT * FROM papers WHERE user_id = ? ORDER BY created_at DESC",
      req.user.id,
    );
    return res.json({ papers: rows.map(mapPaperRow) });
  });

  router.post("/papers", async (req, res) => {
    const parsed = createPaperSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: formatZodError(parsed.error) });
    }

    const db = getDb();
    const data = parsed.data;
    const normalizedSubjectId =
      data.subjectId && data.subjectId !== "general" ? data.subjectId : null;

    if (
      normalizedSubjectId &&
      !(await ensureUserOwnsSubject(db, req.user.id, normalizedSubjectId))
    ) {
      return res.status(404).json({ error: "Subject not found." });
    }

    let id = data.id || `paper-${crypto.randomUUID()}`;
    const existing = await db.get("SELECT id FROM papers WHERE id = ?", id);
    if (existing) {
      id = `paper-${crypto.randomUUID()}`;
    }

    const now = new Date().toISOString();
    const uploadedAt = data.uploadedAt || new Date().toLocaleDateString();

    await db.run(
      `INSERT INTO papers (id, user_id, subject_id, name, text, page_count, size, uploaded_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      req.user.id,
      normalizedSubjectId,
      data.name,
      data.text,
      data.pageCount,
      data.size,
      uploadedAt,
      now,
    );

    const created = await db.get(
      "SELECT * FROM papers WHERE id = ? AND user_id = ?",
      id,
      req.user.id,
    );
    return res.status(201).json({ paper: mapPaperRow(created) });
  });

  router.delete("/papers/:id", async (req, res) => {
    const db = getDb();
    const result = await db.run(
      "DELETE FROM papers WHERE id = ? AND user_id = ?",
      req.params.id,
      req.user.id,
    );
    if (result.changes === 0) {
      return res.status(404).json({ error: "Paper not found." });
    }
    return res.json({ ok: true, id: req.params.id });
  });

  return router;
}
