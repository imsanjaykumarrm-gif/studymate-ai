import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_DATA_DIR = path.resolve(__dirname, "..", "data");
const DEFAULT_DB_PATH = path.join(DEFAULT_DATA_DIR, "studymate.db");

let dbInstance = null;
let currentDbPath = null;

function resolveDbPath() {
  const configured = process.env.DATABASE_PATH?.trim();
  if (configured) {
    return path.resolve(configured);
  }
  return DEFAULT_DB_PATH;
}

export function getDbPath() {
  return currentDbPath ?? resolveDbPath();
}

export function getDb() {
  if (dbInstance) return dbInstance;

  const dbPath = resolveDbPath();
  if (dbPath !== ":memory:") {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }

  const db = new DatabaseSync(dbPath);
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec("PRAGMA foreign_keys = ON;");
  db.exec("PRAGMA busy_timeout = 5000;");

  initSchema(db);

  dbInstance = db;
  currentDbPath = dbPath;
  return db;
}

export function closeDb() {
  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
    currentDbPath = null;
  }
}

function initSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS profiles (
      user_id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      dob TEXT NOT NULL DEFAULT '',
      is_student INTEGER NOT NULL DEFAULT 1,
      kind TEXT NOT NULL DEFAULT 'college' CHECK (kind IN ('school', 'college')),
      institution TEXT NOT NULL DEFAULT '',
      degree TEXT NOT NULL DEFAULT '',
      course TEXT NOT NULL DEFAULT '',
      klass TEXT NOT NULL DEFAULT '',
      board TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS subjects (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      name TEXT NOT NULL,
      kind TEXT NOT NULL CHECK (kind IN ('school', 'college')),
      course TEXT NOT NULL DEFAULT '',
      degree TEXT NOT NULL DEFAULT '',
      klass TEXT NOT NULL DEFAULT '',
      board TEXT NOT NULL DEFAULT '',
      exam_in_days INTEGER NOT NULL DEFAULT 30,
      exam_date TEXT NOT NULL,
      file_name TEXT,
      syllabus_id TEXT,
      syllabus_text TEXT NOT NULL DEFAULT '',
      topics_json TEXT NOT NULL DEFAULT '[]',
      study_guide_json TEXT NOT NULL DEFAULT '[]',
      expected_questions_json TEXT NOT NULL DEFAULT '[]',
      quiz_json TEXT NOT NULL DEFAULT '[]',
      flashcards_json TEXT NOT NULL DEFAULT '[]',
      is_generated INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_subjects_user_created
      ON subjects(user_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS completed_topics (
      user_id TEXT NOT NULL,
      subject_id TEXT NOT NULL,
      topic_id TEXT NOT NULL,
      completed_at TEXT NOT NULL,
      PRIMARY KEY (user_id, subject_id, topic_id),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (subject_id) REFERENCES subjects(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS quiz_attempts (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      subject_id TEXT NOT NULL,
      percent INTEGER NOT NULL,
      correct INTEGER NOT NULL,
      total INTEGER NOT NULL,
      topic_results_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (subject_id) REFERENCES subjects(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_quiz_attempts_user_subject
      ON quiz_attempts(user_id, subject_id, created_at ASC);

    CREATE TABLE IF NOT EXISTS chats (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      subject_id TEXT,
      title TEXT NOT NULL,
      messages_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (subject_id) REFERENCES subjects(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_chats_user_updated
      ON chats(user_id, updated_at DESC);

    CREATE TABLE IF NOT EXISTS papers (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      subject_id TEXT,
      name TEXT NOT NULL,
      text TEXT NOT NULL,
      page_count INTEGER NOT NULL DEFAULT 1,
      size INTEGER NOT NULL DEFAULT 0,
      uploaded_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (subject_id) REFERENCES subjects(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_papers_user_created
      ON papers(user_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS subject_files (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      subject_id TEXT NOT NULL,
      category TEXT NOT NULL CHECK (category IN ('syllabus', 'notes', 'textbook')),
      file_name TEXT NOT NULL,
      extracted_text TEXT NOT NULL DEFAULT '',
      page_count INTEGER NOT NULL DEFAULT 1,
      char_count INTEGER NOT NULL DEFAULT 0,
      size INTEGER NOT NULL DEFAULT 0,
      is_legacy INTEGER NOT NULL DEFAULT 0,
      is_generated INTEGER NOT NULL DEFAULT 0,
      topics_json TEXT NOT NULL DEFAULT '[]',
      study_guide_json TEXT NOT NULL DEFAULT '[]',
      expected_questions_json TEXT NOT NULL DEFAULT '[]',
      quiz_json TEXT NOT NULL DEFAULT '[]',
      flashcards_json TEXT NOT NULL DEFAULT '[]',
      generated_at TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (subject_id) REFERENCES subjects(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_subject_files_user_subject
      ON subject_files(user_id, subject_id, created_at ASC);
  `);

  // Additive migrations for existing databases (never delete or overwrite saved data)
  ensureColumn(db, "profiles", "degree", "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, "profiles", "course", "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, "profiles", "klass", "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, "profiles", "board", "TEXT NOT NULL DEFAULT ''");

  ensureColumn(db, "subject_files", "is_generated", "INTEGER NOT NULL DEFAULT 0");
  ensureColumn(db, "subject_files", "topics_json", "TEXT NOT NULL DEFAULT '[]'");
  ensureColumn(db, "subject_files", "study_guide_json", "TEXT NOT NULL DEFAULT '[]'");
  ensureColumn(db, "subject_files", "expected_questions_json", "TEXT NOT NULL DEFAULT '[]'");
  ensureColumn(db, "subject_files", "quiz_json", "TEXT NOT NULL DEFAULT '[]'");
  ensureColumn(db, "subject_files", "flashcards_json", "TEXT NOT NULL DEFAULT '[]'");
  ensureColumn(db, "subject_files", "generated_at", "TEXT");
}

const ALLOWED_MIGRATION_TABLES = new Set(["profiles", "subjects", "subject_files"]);

function ensureColumn(db, tableName, columnName, definition) {
  if (!ALLOWED_MIGRATION_TABLES.has(tableName)) {
    throw new Error(`Disallowed migration table: ${tableName}`);
  }
  const cols = db.prepare(`PRAGMA table_info(${tableName})`).all();
  if (cols.some((col) => col.name === columnName)) return;
  db.exec(`ALTER TABLE ${tableName} ADD COLUMN ${columnName} ${definition};`);
}

export function safeJsonParse(raw, fallback) {
  try {
    const parsed = JSON.parse(raw);
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}

export function formatLocalDate(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function computeExamDate(daysFromToday) {
  const date = new Date();
  date.setHours(0, 0, 0, 0);
  date.setDate(date.getDate() + Number(daysFromToday));
  return formatLocalDate(date);
}

export function computeRemainingDays(examDateStr, fallbackDays = 30) {
  if (typeof examDateStr !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(examDateStr)) {
    return Math.max(0, Number(fallbackDays) || 0);
  }
  const [y, m, d] = examDateStr.split("-").map(Number);
  const target = new Date(y, m - 1, d);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const diffMs = target.getTime() - today.getTime();
  return Math.max(0, Math.round(diffMs / 86_400_000));
}
