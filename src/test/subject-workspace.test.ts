// @vitest-environment node
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mockGenerateContent = vi.fn();

vi.mock("dotenv", () => ({
  default: { config: () => ({}) },
  config: () => ({}),
}));

vi.mock("@google/genai", () => ({
  GoogleGenAI: class MockGoogleGenAI {
    models = {
      generateContent: mockGenerateContent,
    };
  },
}));

import {
  SHORT_CONTENT_MESSAGE,
  combineSubjectSources,
  isSingleFileTooShort,
} from "../../server/subject-files.js";
import { COURSES_BY_DEGREE, DEGREES, profileSchema } from "../../server/validate.js";

/** Build a valid minimal PDF buffer containing real extractable text. */
function buildPdf(text: string): Buffer {
  const escape = (s: string) =>
    s.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
  const lines = text.split("\n");
  const streamLines = ["BT", "/F1 10 Tf", "36 740 Td", "12 TL"];
  for (const line of lines) {
    streamLines.push(`(${escape(line)}) Tj T*`);
  }
  streamLines.push("ET");
  const stream = streamLines.join("\n");

  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [4 0 R] /Count 1 >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>",
    `<< /Length ${Buffer.byteLength(stream, "latin1")} >>\nstream\n${stream}\nendstream`,
  ];

  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  for (let i = 0; i < objects.length; i += 1) {
    offsets.push(Buffer.byteLength(pdf, "latin1"));
    pdf += `${i + 1} 0 obj\n${objects[i]}\nendobj\n`;
  }
  const xrefPos = Buffer.byteLength(pdf, "latin1");
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += "0000000000 65535 f \n";
  for (let i = 1; i <= objects.length; i += 1) {
    pdf += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;
  return Buffer.from(pdf, "latin1");
}

describe("profile validation (Degree / Course & Class / Board)", () => {
  it("accepts valid college Degree + matching Course pairs", () => {
    for (const degree of DEGREES) {
      const course = COURSES_BY_DEGREE[degree][0];
      const parsed = profileSchema.safeParse({
        name: "Asha",
        dob: "2004-05-10",
        isStudent: true,
        kind: "college",
        institution: "City College",
        degree,
        course,
      });
      expect(parsed.success).toBe(true);
    }
  });

  it("rejects college profiles missing Degree/Course or with mismatched Course", () => {
    const missing = profileSchema.safeParse({
      name: "Asha",
      isStudent: true,
      kind: "college",
      degree: "",
      course: "",
    });
    expect(missing.success).toBe(false);

    const mismatched = profileSchema.safeParse({
      name: "Asha",
      isStudent: true,
      kind: "college",
      degree: "BE",
      course: "Accounting and Finance",
    });
    expect(mismatched.success).toBe(false);
  });

  it("accepts valid school Class + Board and rejects missing values", () => {
    const valid = profileSchema.safeParse({
      name: "Ravi",
      isStudent: true,
      kind: "school",
      klass: "Class 10",
      board: "CBSE",
    });
    expect(valid.success).toBe(true);

    const missing = profileSchema.safeParse({
      name: "Ravi",
      isStudent: true,
      kind: "school",
      klass: "",
      board: "CBSE",
    });
    expect(missing.success).toBe(false);
  });
});

describe("short content detection and combining multiple files", () => {
  it("detects short heading-only files", () => {
    expect(isSingleFileTooShort("Unit 1, Unit 2\nUnit 3, Unit 4\nUnit 5")).toBe(true);
    expect(
      isSingleFileTooShort(
        "Syllabus\nUnit 1: Introduction\nUnit 2: Basics\nUnit 3: Core\nUnit 4: Advanced\nUnit 5: Applications\nCourse Outcomes\nReferences",
      ),
    ).toBe(true);
  });

  it("accepts detailed study material with real explanations", () => {
    const rich =
      "Arrays store elements contiguously in memory and support constant-time random access by index. " +
      "Linked lists connect nodes using pointers so inserting or deleting at the head takes constant time. " +
      "Binary search trees maintain left children smaller than the parent and right children greater, enabling logarithmic search when balanced. " +
      "Graph traversal algorithms such as breadth-first search use a queue to explore level by level, while depth-first search uses a stack or recursion.";
    expect(isSingleFileTooShort(rich)).toBe(false);
  });

  it("combines syllabus, multiple notes, and textbook fairly within budget", () => {
    const result = combineSubjectSources(
      [
        { category: "textbook", fileName: "book.pdf", text: "B".repeat(50000) },
        { category: "notes", fileName: "unit1.pdf", text: "N1 ".repeat(12000) },
        { category: "syllabus", fileName: "syllabus.pdf", text: "Unit 1 Arrays Unit 2 Trees" },
      ],
      40000,
    );

    expect(result.fileCount).toBe(3);
    expect(result.truncated).toBe(true);
    expect(result.combinedText.length).toBeLessThanOrEqual(40000);
    expect(result.combinedText).toContain("=== SYLLABUS: syllabus.pdf ===");
    expect(result.combinedText).toContain("Unit 1 Arrays Unit 2 Trees");
    expect(result.combinedText).toContain("=== NOTES: unit1.pdf ===");
    expect(result.combinedText).toContain("=== TEXTBOOK: book.pdf ===");
  });
});

describe("subject workspace API, legacy migration, and user isolation", () => {
  const originalEnv = { ...process.env };
  let tmpDir = "";
  let dbModule: typeof import("../../server/db.js") | null = null;
  let server: import("node:http").Server | null = null;

  beforeEach(() => {
    vi.clearAllMocks();
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "studymate-workspace-"));
    process.env.GEMINI_API_KEY = "AIzaTestFakeSecretKeyForWorkspaceTests12345";
    process.env.GEMINI_MODEL = "gemini-2.5-flash";
    process.env.GEMINI_FALLBACK_MODEL = "";
    process.env.JWT_SECRET = "test-jwt-secret-for-workspace-integration-tests";
    process.env.DATABASE_PATH = path.join(tmpDir, "legacy.db");
  });

  afterEach(async () => {
    if (server) {
      await new Promise<void>((resolve) => server!.close(() => resolve()));
      server = null;
    }
    if (dbModule) {
      try {
        dbModule.closeDb();
      } catch {
        // Ignore close errors in cleanup
      }
      dbModule = null;
    }
    process.env = { ...originalEnv };
    vi.restoreAllMocks();
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      // Windows may briefly hold WAL handle
    }
  });

  it("migrates legacy DB safely, supports 3 upload areas, blocks short single file, and isolates users", async () => {
    // 1. Create a legacy SQLite DB (WITHOUT degree/course/klass/board on profiles and WITHOUT subject_files table)
    const legacyDb = new DatabaseSync(process.env.DATABASE_PATH!);
    legacyDb.exec(`
      CREATE TABLE users (
        id TEXT PRIMARY KEY,
        email TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE profiles (
        user_id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        dob TEXT NOT NULL DEFAULT '',
        is_student INTEGER NOT NULL DEFAULT 1,
        kind TEXT NOT NULL DEFAULT 'college',
        institution TEXT NOT NULL DEFAULT '',
        updated_at TEXT NOT NULL
      );
      CREATE TABLE subjects (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        name TEXT NOT NULL,
        kind TEXT NOT NULL,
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
        updated_at TEXT NOT NULL
      );
    `);

    const bcrypt = await import("bcryptjs");
    const hash = await bcrypt.hash("Password123", 4);
    const now = new Date().toISOString();

    legacyDb
      .prepare("INSERT INTO users (id, email, password_hash, created_at, updated_at) VALUES (?, ?, ?, ?, ?)")
      .run("user-a", "alice@example.com", hash, now, now);
    legacyDb
      .prepare(
        "INSERT INTO profiles (user_id, name, dob, is_student, kind, institution, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
      )
      .run("user-a", "Alice", "2004-01-01", 1, "college", "MIT", now);
    legacyDb
      .prepare(
        `INSERT INTO subjects (
          id, user_id, name, kind, course, degree, exam_in_days, exam_date,
          file_name, syllabus_text, topics_json, is_generated, created_at, updated_at
        ) VALUES (?, ?, ?, 'college', 'CSE', 'BE', 15, '2026-12-30', ?, ?, ?, 1, ?, ?)`,
      )
      .run(
        "sub-legacy",
        "user-a",
        "Operating Systems",
        "os-old-syllabus.pdf",
        "Unit 1 Processes and Threads. Unit 2 CPU Scheduling. Unit 3 Deadlocks.",
        JSON.stringify([
          {
            id: "topic-1",
            title: "CPU Scheduling",
            priority: "High",
            summary: "Preemptive and non-preemptive scheduling.",
            points: ["FCFS", "SJF", "Round Robin"],
            mastery: 0,
          },
        ]),
        now,
        now,
      );
    legacyDb.close();

    // 2. Start app (runs additive migration cleanly)
    dbModule = await import("../../server/db.js");
    dbModule.closeDb(); // Force re-open against process.env.DATABASE_PATH
    const { createApp } = await import("../../server/index.js");
    const app = createApp();
    server = await new Promise<import("node:http").Server>((resolve) => {
      const s = app.listen(0, "127.0.0.1", () => resolve(s));
    });

    const addr = server.address();
    const base = `http://127.0.0.1:${typeof addr === "object" && addr ? addr.port : 0}`;

    // 3. Alice logs in — missing Degree/Course => profileCompleted must be false
    const loginRes = await fetch(`${base}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "alice@example.com", password: "Password123" }),
    });
    expect(loginRes.status).toBe(200);
    const loginBody = await loginRes.json();
    expect(loginBody.profileCompleted).toBe(false);
    const aliceCookie = (loginRes.headers.get("set-cookie") ?? "").split(";")[0];

    // Bootstrap preserves Alice's existing profile and legacy subject
    const bootRes = await fetch(`${base}/api/bootstrap`, { headers: { Cookie: aliceCookie } });
    const boot = await bootRes.json();
    expect(boot.profileSaved).toBe(true);
    expect(boot.profileCompleted).toBe(false);
    expect(boot.profile.name).toBe("Alice");
    expect(boot.subjects).toHaveLength(1);
    expect(boot.subjects[0].id).toBe("sub-legacy");
    expect(boot.subjects[0].hasLegacySyllabus).toBe(true);
    expect(boot.subjects[0].fileName).toBe("os-old-syllabus.pdf");
    expect(boot.subjects[0].topics).toHaveLength(1);

    // Save Degree + Course on Details page
    const saveProfileRes = await fetch(`${base}/api/profile`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", Cookie: aliceCookie },
      body: JSON.stringify({
        name: "Alice",
        dob: "2004-01-01",
        isStudent: true,
        kind: "college",
        institution: "MIT",
        degree: "BE",
        course: "AI and Data Science",
      }),
    });
    expect(saveProfileRes.status).toBe(200);
    const savedProfile = await saveProfileRes.json();
    expect(savedProfile.profileCompleted).toBe(true);
    expect(savedProfile.profile.degree).toBe("BE");
    expect(savedProfile.profile.course).toBe("AI and Data Science");

    // 4. Create a brand new subject (empty, no files)
    const createSubRes = await fetch(`${base}/api/subjects`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: aliceCookie },
      body: JSON.stringify({
        name: "DBMS",
        kind: "college",
        degree: "BE",
        course: "AI and Data Science",
        examInDays: 30,
        isGenerated: false,
      }),
    });
    expect(createSubRes.status).toBe(201);
    const { subject: dbms } = await createSubRes.json();

    // Generate with 0 files must fail with 400
    const genEmpty = await fetch(`${base}/api/subjects/${dbms.id}/generate`, {
      method: "POST",
      headers: { Cookie: aliceCookie },
    });
    expect(genEmpty.status).toBe(400);

    // 5. Upload a short heading-only Syllabus PDF
    const shortForm = new FormData();
    shortForm.append("category", "syllabus");
    shortForm.append(
      "file",
      new Blob([buildPdf("Unit 1, Unit 2\nUnit 3, Unit 4\nUnit 5")], { type: "application/pdf" }),
      "short-syllabus.pdf",
    );
    const upShort = await fetch(`${base}/api/subjects/${dbms.id}/files`, {
      method: "POST",
      headers: { Cookie: aliceCookie },
      body: shortForm,
    });
    expect(upShort.status).toBe(201);

    // Generating from the sole short file returns 422 friendly message
    const genShort = await fetch(`${base}/api/subjects/${dbms.id}/generate`, {
      method: "POST",
      headers: { Cookie: aliceCookie },
    });
    expect(genShort.status).toBe(422);
    const genShortBody = await genShort.json();
    expect(genShortBody.error).toBe(SHORT_CONTENT_MESSAGE);

    // 6. Reject non-PDF upload
    const badForm = new FormData();
    badForm.append("category", "notes");
    badForm.append("file", new Blob(["hello"], { type: "text/plain" }), "note.txt");
    const upBad = await fetch(`${base}/api/subjects/${dbms.id}/files`, {
      method: "POST",
      headers: { Cookie: aliceCookie },
      body: badForm,
    });
    expect(upBad.status).toBe(400);

    // 7. Upload 2 Notes PDFs + 1 Textbook PDF
    const note1Form = new FormData();
    note1Form.append("category", "notes");
    note1Form.append(
      "file",
      new Blob([buildPdf("SQL joins, normalization 1NF 2NF 3NF BCNF, and relational algebra details.")], {
        type: "application/pdf",
      }),
      "notes-unit1.pdf",
    );
    const upNote1 = await fetch(`${base}/api/subjects/${dbms.id}/files`, {
      method: "POST",
      headers: { Cookie: aliceCookie },
      body: note1Form,
    });
    expect(upNote1.status).toBe(201);

    const note2Form = new FormData();
    note2Form.append("category", "notes");
    note2Form.append(
      "file",
      new Blob([buildPdf("Transactions, ACID properties, serializability, and two-phase locking.")], {
        type: "application/pdf",
      }),
      "notes-unit2.pdf",
    );
    const upNote2 = await fetch(`${base}/api/subjects/${dbms.id}/files`, {
      method: "POST",
      headers: { Cookie: aliceCookie },
      body: note2Form,
    });
    expect(upNote2.status).toBe(201);
    const { file: note2File } = await upNote2.json();

    const bookForm = new FormData();
    bookForm.append("category", "textbook");
    bookForm.append(
      "file",
      new Blob([buildPdf("B+ tree indexing, hashing, query optimization, and recovery mechanisms.")], {
        type: "application/pdf",
      }),
      "dbms-textbook.pdf",
    );
    const upBook = await fetch(`${base}/api/subjects/${dbms.id}/files`, {
      method: "POST",
      headers: { Cookie: aliceCookie },
      body: bookForm,
    });
    expect(upBook.status).toBe(201);
    const upBookBody = await upBook.json();
    expect(upBookBody.subject.files).toHaveLength(4);

    // Delete one note and verify 3 remain
    const delNote = await fetch(`${base}/api/subjects/${dbms.id}/files/${note2File.id}`, {
      method: "DELETE",
      headers: { Cookie: aliceCookie },
    });
    expect(delNote.status).toBe(200);
    const delNoteBody = await delNote.json();
    expect(delNoteBody.subject.files).toHaveLength(3);

    // 8. Generate from all remaining files together (Syllabus + Notes 1 + Textbook)
    mockGenerateContent.mockImplementationOnce(async ({ contents }) => {
      const prompt = String(contents);
      expect(prompt).toContain("=== SYLLABUS: short-syllabus.pdf ===");
      expect(prompt).toContain("=== NOTES: notes-unit1.pdf ===");
      expect(prompt).toContain("=== TEXTBOOK: dbms-textbook.pdf ===");
      return {
        text: JSON.stringify({
          topics: [
            {
              id: "topic-1",
              title: "Normalization",
              priority: "High",
              reason: "Asked frequently in exams.",
              summary: "Removing redundancy with 1NF, 2NF, 3NF, BCNF.",
              points: ["1NF", "2NF", "3NF"],
            },
          ],
          studyGuide: [
            {
              topicId: "topic-1",
              order: 1,
              title: "Normalization",
              priority: "High",
              estimatedTime: "1 hour",
              tips: "Practice decomposition.",
            },
          ],
          expectedQuestions: [
            {
              id: "eq-1",
              question: "Explain 3NF and BCNF with examples.",
              topicTitle: "Normalization",
              priority: "High",
              marks: 10,
              type: "Long Answer",
            },
          ],
        }),
      };
    });

    const genAll = await fetch(`${base}/api/subjects/${dbms.id}/generate`, {
      method: "POST",
      headers: { Cookie: aliceCookie },
    });
    expect(genAll.status).toBe(200);
    const genAllBody = await genAll.json();
    expect(genAllBody.subject.isGenerated).toBe(true);
    expect(genAllBody.subject.topics).toHaveLength(1);
    expect(genAllBody.subject.topics[0].title).toBe("Normalization");

    // 9. Cross-user isolation: Bob signs up and cannot access Alice's subject or files
    const bobSignup = await fetch(`${base}/api/auth/signup`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "bob@example.com", password: "Password123" }),
    });
    expect(bobSignup.status).toBe(201);
    const bobCookie = (bobSignup.headers.get("set-cookie") ?? "").split(";")[0];

    const bobGet = await fetch(`${base}/api/subjects/${dbms.id}`, {
      headers: { Cookie: bobCookie },
    });
    expect(bobGet.status).toBe(404);

    const bobUpload = new FormData();
    bobUpload.append("category", "notes");
    bobUpload.append("file", new Blob([buildPdf("intrusion")], { type: "application/pdf" }), "x.pdf");
    const bobUpRes = await fetch(`${base}/api/subjects/${dbms.id}/files`, {
      method: "POST",
      headers: { Cookie: bobCookie },
      body: bobUpload,
    });
    expect(bobUpRes.status).toBe(404);

    const bobGen = await fetch(`${base}/api/subjects/${dbms.id}/generate`, {
      method: "POST",
      headers: { Cookie: bobCookie },
    });
    expect(bobGen.status).toBe(404);
  }, 15000);
});
