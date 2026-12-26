import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { createClient } from "@libsql/client";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_DATA_DIR = path.resolve(__dirname, "..", "data");
const DEFAULT_DB_PATH = path.join(DEFAULT_DATA_DIR, "studymate.db");

const SCHEMA_STATEMENTS = `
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
`;

const ALLOWED_MIGRATION_TABLES = new Set(["profiles", "subjects", "subject_files"]);

let dbInstance = null;
let initPromise = null;
let currentDbPath = null;
let currentDbMode = null;
let warnedPartialTurso = false;

function getTursoConfig() {
  const url = process.env.TURSO_DATABASE_URL?.trim() || "";
  const authToken = process.env.TURSO_AUTH_TOKEN?.trim() || "";
  if (url && authToken) {
    return { url, authToken };
  }
  if ((url || authToken) && !warnedPartialTurso) {
    warnedPartialTurso = true;
    console.warn(
      "[db] Both TURSO_DATABASE_URL and TURSO_AUTH_TOKEN are required for Turso — falling back to local SQLite.",
    );
  }
  return null;
}

export function isTursoConfigured() {
  return Boolean(process.env.TURSO_DATABASE_URL?.trim() && process.env.TURSO_AUTH_TOKEN?.trim());
}

/** Remove any accidental occurrences of Turso credentials or database URL from text. */
export function sanitizeDbSecrets(text) {
  let result = String(text ?? "Unknown error");
  const token = process.env.TURSO_AUTH_TOKEN?.trim();
  if (token && token.length >= 6) {
    result = result.split(token).join("[REDACTED]");
  }
  const url = process.env.TURSO_DATABASE_URL?.trim();
  if (url && url.length >= 6) {
    result = result.split(url).join("[REDACTED]");
  }
  return result;
}

function resolveDbPath() {
  const configured = process.env.DATABASE_PATH?.trim();
  if (configured) {
    return path.resolve(configured);
  }
  return DEFAULT_DB_PATH;
}

export function getDbPath() {
  if (currentDbMode === "turso") return "Turso";
  return currentDbPath ?? (isTursoConfigured() ? "Turso" : resolveDbPath());
}

export function getDbMode() {
  return currentDbMode ?? (isTursoConfigured() ? "turso" : "sqlite");
}

function normalizeParams(params) {
  return params.map((value) => (value === undefined ? null : value));
}

function rowToPlainObject(row, columns) {
  if (!row) return undefined;
  const obj = {};
  if (Array.isArray(columns) && columns.length > 0) {
    for (let i = 0; i < columns.length; i += 1) {
      const col = columns[i];
      obj[col] = row[col];
    }
    return obj;
  }
  return { ...row };
}

function createSqliteAdapter(rawDb) {
  const adapter = {
    mode: "sqlite",
    async get(sql, ...params) {
      const row = rawDb.prepare(sql).get(...normalizeParams(params));
      return row ? { ...row } : undefined;
    },
    async all(sql, ...params) {
      const rows = rawDb.prepare(sql).all(...normalizeParams(params));
      return rows.map((row) => ({ ...row }));
    },
    async run(sql, ...params) {
      const info = rawDb.prepare(sql).run(...normalizeParams(params));
      return { changes: Number(info?.changes ?? 0) };
    },
    async exec(sql) {
      rawDb.exec(sql);
    },
    async transaction(fn) {
      rawDb.exec("BEGIN");
      try {
        const result = await fn(adapter);
        rawDb.exec("COMMIT");
        return result;
      } catch (error) {
        try {
          rawDb.exec("ROLLBACK");
        } catch {
          // Ignore rollback errors if transaction already ended
        }
        throw error;
      }
    },
    close() {
      rawDb.close();
      if (dbInstance === adapter) {
        dbInstance = null;
        initPromise = null;
        currentDbPath = null;
        currentDbMode = null;
      }
    },
  };
  return adapter;
}

function makeLibsqlRunner(executor) {
  return {
    async get(sql, ...params) {
      const result = await executor.execute({ sql, args: normalizeParams(params) });
      const first = result.rows[0];
      return first ? rowToPlainObject(first, result.columns) : undefined;
    },
    async all(sql, ...params) {
      const result = await executor.execute({ sql, args: normalizeParams(params) });
      return result.rows.map((row) => rowToPlainObject(row, result.columns));
    },
    async run(sql, ...params) {
      const result = await executor.execute({ sql, args: normalizeParams(params) });
      return { changes: Number(result.rowsAffected ?? 0) };
    },
    async exec(sql) {
      if (typeof executor.executeMultiple === "function") {
        await executor.executeMultiple(sql);
      } else {
        await executor.execute(sql);
      }
    },
  };
}

function createLibsqlAdapter(client) {
  const runner = makeLibsqlRunner(client);
  const adapter = {
    mode: "turso",
    ...runner,
    async transaction(fn) {
      const tx = await client.transaction("write");
      try {
        await tx.execute("PRAGMA foreign_keys = ON;");
        const txRunner = makeLibsqlRunner(tx);
        const result = await fn(txRunner);
        await tx.commit();
        return result;
      } catch (error) {
        try {
          await tx.rollback();
        } catch {
          // Ignore rollback errors if transaction already closed
        }
        throw error;
      } finally {
        try {
          tx.close();
        } catch {
          // Ignore close errors
        }
      }
    },
    close() {
      client.close();
      if (dbInstance === adapter) {
        dbInstance = null;
        initPromise = null;
        currentDbPath = null;
        currentDbMode = null;
      }
    },
  };
  return adapter;
}

function createDbInstance() {
  const turso = getTursoConfig();
  if (turso) {
    const client = createClient({
      url: turso.url,
      authToken: turso.authToken,
    });
    currentDbMode = "turso";
    currentDbPath = null;
    return createLibsqlAdapter(client);
  }

  const dbPath = resolveDbPath();
  if (dbPath !== ":memory:") {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }

  const rawDb = new DatabaseSync(dbPath);
  rawDb.exec("PRAGMA journal_mode = WAL;");
  rawDb.exec("PRAGMA foreign_keys = ON;");
  rawDb.exec("PRAGMA busy_timeout = 5000;");

  currentDbMode = "sqlite";
  currentDbPath = dbPath;
  return createSqliteAdapter(rawDb);
}

export function getDb() {
  if (!dbInstance) {
    dbInstance = createDbInstance();
  }
  return dbInstance;
}

export async function initDb() {
  const db = getDb();
  if (!initPromise) {
    initPromise = (async () => {
      await db.exec("PRAGMA foreign_keys = ON;");
      await initSchema(db);
      return db;
    })().catch((error) => {
      initPromise = null;
      throw error;
    });
  }
  return initPromise;
}

export function closeDb() {
  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
    initPromise = null;
    currentDbPath = null;
    currentDbMode = null;
  }
}

async function initSchema(db) {
  await db.exec(SCHEMA_STATEMENTS);

  // Additive migrations for existing databases (never delete or overwrite saved data)
  await ensureColumn(db, "profiles", "degree", "TEXT NOT NULL DEFAULT ''");
  await ensureColumn(db, "profiles", "course", "TEXT NOT NULL DEFAULT ''");
  await ensureColumn(db, "profiles", "klass", "TEXT NOT NULL DEFAULT ''");
  await ensureColumn(db, "profiles", "board", "TEXT NOT NULL DEFAULT ''");

  await ensureColumn(db, "subject_files", "is_generated", "INTEGER NOT NULL DEFAULT 0");
  await ensureColumn(db, "subject_files", "topics_json", "TEXT NOT NULL DEFAULT '[]'");
  await ensureColumn(db, "subject_files", "study_guide_json", "TEXT NOT NULL DEFAULT '[]'");
  await ensureColumn(db, "subject_files", "expected_questions_json", "TEXT NOT NULL DEFAULT '[]'");
  await ensureColumn(db, "subject_files", "quiz_json", "TEXT NOT NULL DEFAULT '[]'");
  await ensureColumn(db, "subject_files", "flashcards_json", "TEXT NOT NULL DEFAULT '[]'");
  await ensureColumn(db, "subject_files", "generated_at", "TEXT");
}

async function ensureColumn(db, tableName, columnName, definition) {
  if (!ALLOWED_MIGRATION_TABLES.has(tableName)) {
    throw new Error(`Disallowed migration table: ${tableName}`);
  }
  const cols = await db.all(`PRAGMA table_info(${tableName})`);
  if (cols.some((col) => col.name === columnName)) return;
  await db.exec(`ALTER TABLE ${tableName} ADD COLUMN ${columnName} ${definition};`);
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
