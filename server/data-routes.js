import crypto from "node:crypto";
import express from "express";

import { computeExamDate, computeRemainingDays, getDb, safeJsonParse } from "./db.js";
import {
  appendChatMessageSchema,
  createChatSchema,
  createPaperSchema,
  createSubjectSchema,
  formatZodError,
  profileSchema,
  quizAttemptSchema,
  toggleCompletedSchema,
  updateChatSchema,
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
    createdAt: row.created_at,
  };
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

export function getSubjectFilesMap(db, userId) {
  const rows = db
    .prepare(
      `SELECT id, subject_id, category, file_name, page_count, char_count, size, is_legacy, created_at
       FROM subject_files
       WHERE user_id = ?
       ORDER BY created_at ASC`,
    )
    .all(userId);
  const map = new Map();
  for (const row of rows) {
    const file = mapSubjectFileRow(row);
    const list = map.get(file.subjectId) ?? [];
    list.push(file);
    map.set(file.subjectId, list);
  }
  return map;
}

export function getSubjectFilesForUser(db, userId, subjectId) {
  return db
    .prepare(
      `SELECT id, subject_id, category, file_name, page_count, char_count, size, is_legacy, created_at
       FROM subject_files
       WHERE user_id = ? AND subject_id = ?
       ORDER BY created_at ASC`,
    )
    .all(userId, subjectId)
    .map(mapSubjectFileRow);
}

export function getSubjectWithFiles(db, userId, subjectId) {
  const row = db
    .prepare("SELECT * FROM subjects WHERE id = ? AND user_id = ?")
    .get(subjectId, userId);
  if (!row) return null;
  const files = getSubjectFilesForUser(db, userId, subjectId);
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

function ensureUserOwnsSubject(db, userId, subjectId) {
  return db
    .prepare("SELECT id FROM subjects WHERE id = ? AND user_id = ?")
    .get(subjectId, userId);
}

export function getUserBootstrapData(userId) {
  const db = getDb();

  const profileRow = db
    .prepare(
      "SELECT name, dob, is_student, kind, institution, degree, course, klass, board FROM profiles WHERE user_id = ?",
    )
    .get(userId);
  const mappedProfile = mapProfileRow(profileRow);

  const subjectFilesMap = getSubjectFilesMap(db, userId);
  const subjectRows = db
    .prepare("SELECT * FROM subjects WHERE user_id = ? ORDER BY created_at DESC")
    .all(userId);
  const subjects = subjectRows.map((row) =>
    mapSubjectRow(row, subjectFilesMap.get(row.id) ?? []),
  );

  const completedRows = db
    .prepare("SELECT subject_id, topic_id FROM completed_topics WHERE user_id = ?")
    .all(userId);
  const completed = {};
  for (const row of completedRows) {
    if (!completed[row.subject_id]) completed[row.subject_id] = [];
    completed[row.subject_id].push(row.topic_id);
  }

  const attemptRows = db
    .prepare(
      "SELECT * FROM quiz_attempts WHERE user_id = ? ORDER BY created_at ASC",
    )
    .all(userId);
  const quizAttempts = {};
  const quizScores = {};
  for (const row of attemptRows) {
    const attempt = mapQuizAttemptRow(row);
    if (!quizAttempts[attempt.subjectId]) quizAttempts[attempt.subjectId] = [];
    quizAttempts[attempt.subjectId].push(attempt);
    if (!quizScores[attempt.subjectId]) quizScores[attempt.subjectId] = [];
    quizScores[attempt.subjectId].push(attempt.percent);
  }

  const chatRows = db
    .prepare("SELECT * FROM chats WHERE user_id = ? ORDER BY updated_at DESC")
    .all(userId);
  const chats = chatRows.map(mapChatRow);

  const paperRows = db
    .prepare("SELECT * FROM papers WHERE user_id = ? ORDER BY created_at DESC")
    .all(userId);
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
  router.get("/bootstrap", (req, res) => {
    const data = getUserBootstrapData(req.user.id);
    return res.json({
      user: { id: req.user.id, email: req.user.email },
      ...data,
    });
  });

  // Profile
  router.get("/profile", (req, res) => {
    const db = getDb();
    const row = db
      .prepare(
        "SELECT name, dob, is_student, kind, institution, degree, course, klass, board FROM profiles WHERE user_id = ?",
      )
      .get(req.user.id);
    const profile = mapProfileRow(row);
    return res.json({
      profile: profile ?? DEFAULT_PROFILE,
      profileSaved: Boolean(profile),
      profileCompleted: isProfileComplete(row),
    });
  });

  router.put("/profile", (req, res) => {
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
    db.prepare(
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
    ).run(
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
  router.get("/subjects", (req, res) => {
    const db = getDb();
    const subjectFilesMap = getSubjectFilesMap(db, req.user.id);
    const rows = db
      .prepare("SELECT * FROM subjects WHERE user_id = ? ORDER BY created_at DESC")
      .all(req.user.id);
    return res.json({
      subjects: rows.map((row) => mapSubjectRow(row, subjectFilesMap.get(row.id) ?? [])),
    });
  });

  router.get("/subjects/:id", (req, res) => {
    const db = getDb();
    const subject = getSubjectWithFiles(db, req.user.id, req.params.id);
    if (!subject) {
      return res.status(404).json({ error: "Subject not found." });
    }
    return res.json({ subject });
  });

  // Subject uploaded files (syllabus, notes, textbook)
  router.get("/subjects/:id/files", (req, res) => {
    const db = getDb();
    if (!ensureUserOwnsSubject(db, req.user.id, req.params.id)) {
      return res.status(404).json({ error: "Subject not found." });
    }
    const files = getSubjectFilesForUser(db, req.user.id, req.params.id);
    return res.json({ files });
  });

  router.delete("/subjects/:id/files/:fileId", (req, res) => {
    const db = getDb();
    const subjectRow = db
      .prepare("SELECT * FROM subjects WHERE id = ? AND user_id = ?")
      .get(req.params.id, req.user.id);
    if (!subjectRow) {
      return res.status(404).json({ error: "Subject not found." });
    }

    const fileRow = db
      .prepare(
        "SELECT id, category, file_name, is_legacy FROM subject_files WHERE id = ? AND subject_id = ? AND user_id = ?",
      )
      .get(req.params.fileId, req.params.id, req.user.id);
    if (!fileRow) {
      return res.status(404).json({ error: "File not found." });
    }

    db.prepare(
      "DELETE FROM subject_files WHERE id = ? AND subject_id = ? AND user_id = ?",
    ).run(req.params.fileId, req.params.id, req.user.id);

    // If deleting a syllabus file on a subject that hasn't generated study material yet,
    // clear file_name/syllabus_text so the slot cleanly shows as empty again.
    if (fileRow.category === "syllabus" && !subjectRow.is_generated) {
      db.prepare(
        "UPDATE subjects SET file_name = NULL, syllabus_text = '', updated_at = ? WHERE id = ? AND user_id = ?",
      ).run(new Date().toISOString(), req.params.id, req.user.id);
    }

    const subject = getSubjectWithFiles(db, req.user.id, req.params.id);
    return res.json({ ok: true, id: req.params.fileId, subject });
  });

  router.post("/subjects", (req, res) => {
    const parsed = createSubjectSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: formatZodError(parsed.error) });
    }

    const data = parsed.data;
    const db = getDb();
    const now = new Date().toISOString();
    const examDate = computeExamDate(data.examInDays);

    let id = data.id || `sub-${crypto.randomUUID()}`;
    const existing = db.prepare("SELECT id FROM subjects WHERE id = ?").get(id);
    if (existing) {
      id = `sub-${crypto.randomUUID()}`;
    }

    db.prepare(
      `INSERT INTO subjects (
        id, user_id, name, kind, course, degree, klass, board,
        exam_in_days, exam_date, file_name, syllabus_id, syllabus_text,
        topics_json, study_guide_json, expected_questions_json,
        quiz_json, flashcards_json, is_generated, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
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

    const created = getSubjectWithFiles(db, req.user.id, id);
    return res.status(201).json({ subject: created });
  });

  router.patch("/subjects/:id", (req, res) => {
    const parsed = updateSubjectSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: formatZodError(parsed.error) });
    }

    const db = getDb();
    const existing = db
      .prepare("SELECT * FROM subjects WHERE id = ? AND user_id = ?")
      .get(req.params.id, req.user.id);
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

    db.prepare(`UPDATE subjects SET ${fields.join(", ")} WHERE id = ? AND user_id = ?`).run(
      ...values,
    );

    const updated = getSubjectWithFiles(db, req.user.id, req.params.id);
    return res.json({ subject: updated });
  });

  router.delete("/subjects/:id", (req, res) => {
    const db = getDb();
    const result = db
      .prepare("DELETE FROM subjects WHERE id = ? AND user_id = ?")
      .run(req.params.id, req.user.id);

    if (result.changes === 0) {
      return res.status(404).json({ error: "Subject not found." });
    }
    return res.json({ ok: true, id: req.params.id });
  });

  // Study guide topic completion
  router.put("/subjects/:id/completed", (req, res) => {
    const parsed = toggleCompletedSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: formatZodError(parsed.error) });
    }

    const db = getDb();
    if (!ensureUserOwnsSubject(db, req.user.id, req.params.id)) {
      return res.status(404).json({ error: "Subject not found." });
    }

    const { topicId, completed: desired } = parsed.data;
    const existing = db
      .prepare(
        "SELECT 1 FROM completed_topics WHERE user_id = ? AND subject_id = ? AND topic_id = ?",
      )
      .get(req.user.id, req.params.id, topicId);

    const shouldComplete = desired !== undefined ? desired : !existing;

    if (shouldComplete && !existing) {
      db.prepare(
        "INSERT INTO completed_topics (user_id, subject_id, topic_id, completed_at) VALUES (?, ?, ?, ?)",
      ).run(req.user.id, req.params.id, topicId, new Date().toISOString());
    } else if (!shouldComplete && existing) {
      db.prepare(
        "DELETE FROM completed_topics WHERE user_id = ? AND subject_id = ? AND topic_id = ?",
      ).run(req.user.id, req.params.id, topicId);
    }

    const rows = db
      .prepare(
        "SELECT topic_id FROM completed_topics WHERE user_id = ? AND subject_id = ?",
      )
      .all(req.user.id, req.params.id);

    return res.json({
      subjectId: req.params.id,
      completedTopicIds: rows.map((row) => row.topic_id),
    });
  });

  // Quiz attempts & scores
  router.post("/subjects/:id/quiz-attempts", (req, res) => {
    const parsed = quizAttemptSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: formatZodError(parsed.error) });
    }

    const db = getDb();
    if (!ensureUserOwnsSubject(db, req.user.id, req.params.id)) {
      return res.status(404).json({ error: "Subject not found." });
    }

    const { percent, correct, total, topicResults } = parsed.data;
    const safeCorrect = Math.min(correct, total);
    const id = `qa-${crypto.randomUUID()}`;
    const now = new Date().toISOString();

    db.prepare(
      `INSERT INTO quiz_attempts (id, user_id, subject_id, percent, correct, total, topic_results_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      id,
      req.user.id,
      req.params.id,
      percent,
      safeCorrect,
      total,
      JSON.stringify(topicResults),
      now,
    );

    const created = db
      .prepare("SELECT * FROM quiz_attempts WHERE id = ? AND user_id = ?")
      .get(id, req.user.id);
    return res.status(201).json({ attempt: mapQuizAttemptRow(created) });
  });

  // Chats (per subject)
  router.get("/chats", (req, res) => {
    const db = getDb();
    const subjectId =
      typeof req.query.subjectId === "string" && req.query.subjectId.trim()
        ? req.query.subjectId.trim()
        : null;

    const rows = subjectId
      ? db
          .prepare(
            "SELECT * FROM chats WHERE user_id = ? AND subject_id = ? ORDER BY updated_at DESC",
          )
          .all(req.user.id, subjectId)
      : db
          .prepare("SELECT * FROM chats WHERE user_id = ? ORDER BY updated_at DESC")
          .all(req.user.id);

    return res.json({ chats: rows.map(mapChatRow) });
  });

  router.post("/chats", (req, res) => {
    const parsed = createChatSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: formatZodError(parsed.error) });
    }

    const db = getDb();
    const { subjectId, title, messages } = parsed.data;

    if (subjectId && !ensureUserOwnsSubject(db, req.user.id, subjectId)) {
      return res.status(404).json({ error: "Subject not found." });
    }

    let id = parsed.data.id || `chat-${crypto.randomUUID()}`;
    const existing = db.prepare("SELECT id FROM chats WHERE id = ?").get(id);
    if (existing) {
      id = `chat-${crypto.randomUUID()}`;
    }

    const normalizedMessages = messages.map((m) => ({
      role: m.role === "user" ? "user" : "ai",
      text: m.text,
    }));
    const now = new Date().toISOString();

    db.prepare(
      `INSERT INTO chats (id, user_id, subject_id, title, messages_json, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(id, req.user.id, subjectId, title, JSON.stringify(normalizedMessages), now, now);

    const created = db
      .prepare("SELECT * FROM chats WHERE id = ? AND user_id = ?")
      .get(id, req.user.id);
    return res.status(201).json({ chat: mapChatRow(created) });
  });

  router.patch("/chats/:id", (req, res) => {
    const parsed = updateChatSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: formatZodError(parsed.error) });
    }

    const db = getDb();
    const existing = db
      .prepare("SELECT * FROM chats WHERE id = ? AND user_id = ?")
      .get(req.params.id, req.user.id);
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
      }));
      fields.push("messages_json = ?");
      values.push(JSON.stringify(normalizedMessages));
    }
    fields.push("updated_at = ?");
    values.push(new Date().toISOString());
    values.push(req.params.id, req.user.id);

    db.prepare(`UPDATE chats SET ${fields.join(", ")} WHERE id = ? AND user_id = ?`).run(
      ...values,
    );

    const updated = db
      .prepare("SELECT * FROM chats WHERE id = ? AND user_id = ?")
      .get(req.params.id, req.user.id);
    return res.json({ chat: mapChatRow(updated) });
  });

  router.post("/chats/:id/messages", (req, res) => {
    const parsed = appendChatMessageSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: formatZodError(parsed.error) });
    }

    const db = getDb();
    const existing = db
      .prepare("SELECT * FROM chats WHERE id = ? AND user_id = ?")
      .get(req.params.id, req.user.id);
    if (!existing) {
      return res.status(404).json({ error: "Chat not found." });
    }

    const currentMessages = safeJsonParse(existing.messages_json, []);
    const nextMessage = {
      role: parsed.data.role === "user" ? "user" : "ai",
      text: parsed.data.text,
    };
    const nextMessages = [...currentMessages, nextMessage].slice(-200);
    const now = new Date().toISOString();

    db.prepare(
      "UPDATE chats SET messages_json = ?, updated_at = ? WHERE id = ? AND user_id = ?",
    ).run(JSON.stringify(nextMessages), now, req.params.id, req.user.id);

    const updated = db
      .prepare("SELECT * FROM chats WHERE id = ? AND user_id = ?")
      .get(req.params.id, req.user.id);
    return res.json({ chat: mapChatRow(updated) });
  });

  router.delete("/chats/:id", (req, res) => {
    const db = getDb();
    const result = db
      .prepare("DELETE FROM chats WHERE id = ? AND user_id = ?")
      .run(req.params.id, req.user.id);
    if (result.changes === 0) {
      return res.status(404).json({ error: "Chat not found." });
    }
    return res.json({ ok: true, id: req.params.id });
  });

  // Uploaded previous-year papers
  router.get("/papers", (req, res) => {
    const db = getDb();
    const rows = db
      .prepare("SELECT * FROM papers WHERE user_id = ? ORDER BY created_at DESC")
      .all(req.user.id);
    return res.json({ papers: rows.map(mapPaperRow) });
  });

  router.post("/papers", (req, res) => {
    const parsed = createPaperSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: formatZodError(parsed.error) });
    }

    const db = getDb();
    const data = parsed.data;
    const normalizedSubjectId =
      data.subjectId && data.subjectId !== "general" ? data.subjectId : null;

    if (normalizedSubjectId && !ensureUserOwnsSubject(db, req.user.id, normalizedSubjectId)) {
      return res.status(404).json({ error: "Subject not found." });
    }

    let id = data.id || `paper-${crypto.randomUUID()}`;
    const existing = db.prepare("SELECT id FROM papers WHERE id = ?").get(id);
    if (existing) {
      id = `paper-${crypto.randomUUID()}`;
    }

    const now = new Date().toISOString();
    const uploadedAt = data.uploadedAt || new Date().toLocaleDateString();

    db.prepare(
      `INSERT INTO papers (id, user_id, subject_id, name, text, page_count, size, uploaded_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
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

    const created = db
      .prepare("SELECT * FROM papers WHERE id = ? AND user_id = ?")
      .get(id, req.user.id);
    return res.status(201).json({ paper: mapPaperRow(created) });
  });

  router.delete("/papers/:id", (req, res) => {
    const db = getDb();
    const result = db
      .prepare("DELETE FROM papers WHERE id = ? AND user_id = ?")
      .run(req.params.id, req.user.id);
    if (result.changes === 0) {
      return res.status(404).json({ error: "Paper not found." });
    }
    return res.json({ ok: true, id: req.params.id });
  });

  return router;
}
