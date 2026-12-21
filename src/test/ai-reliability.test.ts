// @vitest-environment node
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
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
  DEFAULT_CHUNK_SIZE,
  mergeAnalysisResults,
  mergeFlashcardResults,
  mergeQuizResults,
  splitTextIntoChunks,
} from "../../server/chunking.js";
import {
  BUSY_ERROR_MESSAGE,
  DEFAULT_GEMINI_FALLBACK_MODEL,
  DEFAULT_GEMINI_MODEL,
  extractJson,
  generateJson,
  generateText,
  getGeminiFallbackModel,
  getGeminiModel,
  sanitizeSecret,
} from "../../server/gemini.js";
import { extractPdfText } from "../../server/pdf.js";

/** Build a valid minimal multi-page PDF buffer containing real extractable text. */
function buildTestPdf(pages: string[]): Buffer {
  const escapePdfText = (s: string) =>
    s.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");

  const objects: string[] = [];
  const addObj = (body: string) => {
    objects.push(body);
    return objects.length;
  };

  // 1: Catalog, 2: Pages (placeholders)
  const catalogId = addObj("");
  const pagesId = addObj("");
  const fontId = addObj("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
  const pageIds: number[] = [];

  for (const pageText of pages) {
    const lines = pageText.split("\n");
    const streamLines = ["BT", "/F1 9 Tf", "36 760 Td", "11 TL"];
    for (const line of lines) {
      streamLines.push(`(${escapePdfText(line)}) Tj T*`);
    }
    streamLines.push("ET");
    const stream = streamLines.join("\n");
    const contentId = addObj(
      `<< /Length ${Buffer.byteLength(stream, "latin1")} >>\nstream\n${stream}\nendstream`,
    );
    const pageId = addObj(
      `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 ${fontId} 0 R >> >> /Contents ${contentId} 0 R >>`,
    );
    pageIds.push(pageId);
  }

  objects[catalogId - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`;
  objects[pagesId - 1] =
    `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageIds.length} >>`;

  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [0];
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
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;
  return Buffer.from(pdf, "latin1");
}

function makeLongSyllabusPages(unitCount = 5): { pages: string[]; unitMarkers: string[] } {
  const pages: string[] = [];
  const unitMarkers: string[] = [];
  const unitTitles = [
    "Asymptotic Complexity and Recurrences",
    "Linear Structures Stacks and Queues",
    "Balanced Binary Search Trees and Heaps",
    "Graph Traversal Shortest Paths and MST",
    "Dynamic Programming and Greedy Algorithms",
  ];

  for (let u = 0; u < unitCount; u += 1) {
    const title = unitTitles[u % unitTitles.length];
    const marker = `UNIT-${u + 1}-END-TO-END-MARKER-${title}`;
    unitMarkers.push(marker);

    // 4 pages per unit * ~3600 chars per page -> ~72,000 chars total (over 50k limit, within 80k Zod max)
    for (let p = 0; p < 4; p += 1) {
      const lines: string[] = [`Unit ${u + 1}: ${title} - Page ${p + 1}`, marker];
      for (let line = 1; line <= 34; line += 1) {
        lines.push(
          `Section ${u + 1}.${p + 1}.${line}: Core theorems, algorithms, proofs, and exam problems for ${title}.`,
        );
      }
      pages.push(lines.join("\n"));
    }
  }

  return { pages, unitMarkers };
}

describe("gemini reliability (retries, fallback, safety)", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    process.env.GEMINI_API_KEY = "AIzaTestFakeSecretKeyForUnitTestsOnly123456";
    process.env.GEMINI_MODEL = "gemini-2.5-flash";
    process.env.GEMINI_FALLBACK_MODEL = "gemini-3.5-flash";
    process.env.JWT_SECRET = "test-jwt-secret-that-is-plenty-long-for-unit-tests";
    process.env.DATABASE_PATH = ":memory:";
  });

  afterEach(() => {
    vi.useRealTimers();
    process.env = { ...originalEnv };
    vi.restoreAllMocks();
  });

  it("reads main and fallback model env vars with sensible defaults", () => {
    expect(getGeminiModel()).toBe("gemini-2.5-flash");
    expect(getGeminiFallbackModel()).toBe("gemini-3.5-flash");

    delete process.env.GEMINI_MODEL;
    delete process.env.GEMINI_FALLBACK_MODEL;
    expect(getGeminiModel()).toBe(DEFAULT_GEMINI_MODEL);
    expect(getGeminiFallbackModel()).toBe(DEFAULT_GEMINI_FALLBACK_MODEL);

    process.env.GEMINI_FALLBACK_MODEL = "";
    expect(getGeminiFallbackModel()).toBe("");
  });

  it("sanitizes API keys out of error text", () => {
    const leaked = `Failed with key ${process.env.GEMINI_API_KEY}`;
    const cleaned = sanitizeSecret(leaked);
    expect(cleaned).not.toContain(process.env.GEMINI_API_KEY);
    expect(cleaned).toContain("[REDACTED]");
  });

  it("extracts JSON even when wrapped in prose and markdown fences", () => {
    const raw = 'Sure, here is the data:\n```json\n{"topics":[{"title":"Graphs"}]}\n```\nHope it helps!';
    expect(extractJson(raw)).toEqual({ topics: [{ title: "Graphs" }] });
  });

  it("retries up to 2 times on invalid JSON format and instructs model to return valid JSON", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    mockGenerateContent
      .mockResolvedValueOnce({ text: "Not valid JSON at all" })
      .mockResolvedValueOnce({ text: "{broken: json" })
      .mockResolvedValueOnce({ text: JSON.stringify({ topics: [{ title: "Trees" }] }) });

    const result = await generateJson({
      systemInstruction: "Return JSON",
      prompt: "Analyze syllabus",
      validate: (data) => Array.isArray(data?.topics) && data.topics.length > 0,
    });

    expect(result).toEqual({ topics: [{ title: "Trees" }] });
    expect(mockGenerateContent).toHaveBeenCalledTimes(3);
    expect(mockGenerateContent.mock.calls[0][0].model).toBe("gemini-2.5-flash");
    expect(mockGenerateContent.mock.calls[1][0].contents).toContain("Return ONLY valid JSON");
    expect(mockGenerateContent.mock.calls[2][0].contents).toContain("Return ONLY valid JSON");
    expect(warnSpy).toHaveBeenCalled();
  });

  it("retries when JSON parses but does not match the expected format", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    mockGenerateContent
      .mockResolvedValueOnce({ text: JSON.stringify({ wrongKey: [] }) })
      .mockResolvedValueOnce({ text: JSON.stringify({ topics: [] }) })
      .mockResolvedValueOnce({ text: JSON.stringify({ topics: [{ title: "Sorting" }] }) });

    const result = await generateJson({
      systemInstruction: "Return JSON",
      prompt: "Analyze syllabus",
      validate: (data) => Array.isArray(data?.topics) && data.topics.length > 0,
    });

    expect(result.topics).toEqual([{ title: "Sorting" }]);
    expect(mockGenerateContent).toHaveBeenCalledTimes(3);
  });

  it("retries up to 2 times on 503/429/overloaded with increasing delays then tries fallback once", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const err503 = Object.assign(new Error("Service overloaded"), { status: 503 });
    const err429 = Object.assign(new Error("Rate limit exceeded"), { status: 429 });
    const errOverloaded = new Error("The model is overloaded. Please try again later.");

    mockGenerateContent
      .mockRejectedValueOnce(err503)
      .mockRejectedValueOnce(err429)
      .mockRejectedValueOnce(errOverloaded)
      .mockResolvedValueOnce({ text: JSON.stringify({ topics: [{ title: "Fallback Topic" }] }) });

    const promise = generateJson({
      systemInstruction: "Return JSON",
      prompt: "Analyze",
      validate: (data) => Array.isArray(data?.topics) && data.topics.length > 0,
    });

    // Advance past retry delays (1000ms + 2500ms)
    await vi.runAllTimersAsync();
    const result = await promise;

    expect(result).toEqual({ topics: [{ title: "Fallback Topic" }] });
    expect(mockGenerateContent).toHaveBeenCalledTimes(4);
    expect(mockGenerateContent.mock.calls[0][0].model).toBe("gemini-2.5-flash");
    expect(mockGenerateContent.mock.calls[1][0].model).toBe("gemini-2.5-flash");
    expect(mockGenerateContent.mock.calls[2][0].model).toBe("gemini-2.5-flash");
    expect(mockGenerateContent.mock.calls[3][0].model).toBe("gemini-3.5-flash");
  });

  it("throws the friendly busy message when primary retries and fallback all fail", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    mockGenerateContent.mockRejectedValue(
      Object.assign(
        new Error(`429 quota exceeded ${process.env.GEMINI_API_KEY}`),
        { status: 429 },
      ),
    );

    const promise = generateJson({
      systemInstruction: "Return JSON",
      prompt: "Analyze",
    });
    // Attach rejection assertion immediately to avoid unhandled rejection warnings
    const assertion = expect(promise).rejects.toThrow(BUSY_ERROR_MESSAGE);
    await vi.runAllTimersAsync();
    await assertion;

    // 1 initial + 2 retries on main model + 1 try on fallback model = 4
    expect(mockGenerateContent).toHaveBeenCalledTimes(4);
    expect(mockGenerateContent.mock.calls[3][0].model).toBe("gemini-3.5-flash");
  });

  it("does not retry or call fallback on auth errors and never leaks the API key", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    mockGenerateContent.mockRejectedValueOnce(
      Object.assign(new Error(`Invalid API key ${process.env.GEMINI_API_KEY}`), { status: 401 }),
    );

    await expect(
      generateText({
        systemInstruction: "Helper",
        contents: [{ role: "user", parts: [{ text: "Hi" }] }],
      }),
    ).rejects.toThrow(/server configuration/i);

    expect(mockGenerateContent).toHaveBeenCalledTimes(1);
    const logged = warnSpy.mock.calls.flat().join(" ");
    expect(logged).not.toContain(process.env.GEMINI_API_KEY);
  });
});

describe("chunking and merging for large syllabi", () => {
  it("splits long syllabus text into ~12,000 char chunks without losing sections", () => {
    const { pages, unitMarkers } = makeLongSyllabusPages(5);
    const fullText = pages.join("\n\n");
    expect(fullText.length).toBeGreaterThan(50000);

    const chunks = splitTextIntoChunks(fullText, DEFAULT_CHUNK_SIZE);
    expect(chunks.length).toBeGreaterThanOrEqual(5);
    for (const chunk of chunks) {
      expect(chunk.length).toBeLessThanOrEqual(DEFAULT_CHUNK_SIZE);
    }
    const joined = chunks.join("\n\n");
    for (const marker of unitMarkers) {
      expect(joined).toContain(marker);
    }
  });

  it("merges topics without duplicates, keeps High/Medium/Low order, and ensures unique IDs", () => {
    const merged = mergeAnalysisResults(
      [
        {
          topics: [
            { id: "topic-1", title: "Introduction", priority: "Low", points: ["Basics"] },
            { id: "topic-2", title: "Binary Search Trees", priority: "Medium", points: ["Insert"] },
          ],
          studyGuide: [
            {
              topicId: "topic-2",
              title: "Binary Search Trees",
              priority: "Medium",
              estimatedTime: "1 hour",
              tips: "Draw trees step by step.",
            },
          ],
          expectedQuestions: [
            {
              id: "eq-1",
              question: "Explain AVL tree rotations.",
              topicTitle: "Binary Search Trees",
              priority: "Medium",
              marks: 10,
              type: "Long Answer",
            },
          ],
        },
        {
          topics: [
            {
              id: "topic-1",
              title: "Unit 3: Binary Search Trees",
              priority: "High",
              summary: "Detailed balancing, traversal, deletion, and time complexity of BSTs.",
              points: ["Insert", "Delete", "Search"],
            },
            { id: "topic-2", title: "Dynamic Programming", priority: "High", points: ["Memoization"] },
          ],
          studyGuide: [
            {
              topicId: "topic-2",
              title: "Dynamic Programming",
              priority: "High",
              estimatedTime: "2 hours",
            },
          ],
          expectedQuestions: [
            {
              id: "eq-1",
              question: "Explain AVL tree rotations!",
              topicTitle: "Unit 3: Binary Search Trees",
              priority: "High",
              marks: 13,
              type: "Long Answer",
            },
            {
              id: "eq-2",
              question: "Solve 0/1 Knapsack using DP.",
              topicTitle: "Dynamic Programming",
              priority: "High",
              marks: 10,
              type: "Problem",
            },
          ],
        },
      ],
      { subject: "DSA" },
    );

    // Duplicate BST topic removed and upgraded to High
    expect(merged.topics).toHaveLength(3);
    expect(merged.topics.map((t) => t.priority)).toEqual(["High", "High", "Low"]);
    expect(new Set(merged.topics.map((t) => t.id)).size).toBe(3);

    const bst = merged.topics.find((t) => t.title.toLowerCase().includes("binary search trees"));
    expect(bst?.priority).toBe("High");
    expect(bst?.points).toEqual(["Insert", "Delete", "Search"]);

    // Study guide matches unique topic IDs and stays strictly ordered High -> Medium -> Low
    expect(merged.studyGuide.map((g) => g.topicId)).toEqual(merged.topics.map((t) => t.id));
    expect(merged.studyGuide.map((g) => g.order)).toEqual([1, 2, 3]);
    expect(merged.studyGuide.map((g) => g.priority)).toEqual(["High", "High", "Low"]);

    // Duplicate question removed and IDs are unique
    expect(merged.expectedQuestions).toHaveLength(2);
    expect(new Set(merged.expectedQuestions.map((q) => q.id)).size).toBe(2);
  });

  it("merges quiz questions and flashcards evenly across all chunks", () => {
    const chunkQuestions = [
      [
        { question: "Q from part 1A?", options: ["A", "B", "C", "D"], answer: 0 },
        { question: "Q from part 1B?", options: ["A", "B", "C", "D"], answer: 1 },
      ],
      [
        { question: "Q from part 2A?", options: ["A", "B", "C", "D"], answer: 2 },
        { question: "Q from part 1A?", options: ["A", "B", "C", "D"], answer: 0 },
      ],
      [
        { question: "Q from part 3A?", options: ["A", "B", "C", "D"], answer: 3 },
      ],
      [
        { question: "Q from part 4A?", options: ["A", "B", "C", "D"], answer: 1 },
      ],
    ];

    const quiz = mergeQuizResults(chunkQuestions, { count: 4, topics: [], subject: "DSA" });
    expect(quiz.map((q) => q.question)).toEqual([
      "Q from part 1A?",
      "Q from part 2A?",
      "Q from part 3A?",
      "Q from part 4A?",
    ]);
    expect(new Set(quiz.map((q) => q.id)).size).toBe(4);

    const flashcards = mergeFlashcardResults(
      [
        [{ front: "Term 1", back: "Def 1", priority: "Low" }],
        [{ front: "Term 2", back: "Def 2", priority: "High" }],
        [{ front: "Term 3", back: "Def 3", priority: "Medium" }],
        [{ front: "Term 4", back: "Def 4", priority: "High" }],
      ],
      { count: 4, topics: [], subject: "DSA" },
    );
    expect(flashcards.map((c) => c.priority)).toEqual(["High", "High", "Medium", "Low"]);
    expect(new Set(flashcards.map((c) => c.id)).size).toBe(4);
  });
});

describe("long PDF end-to-end backend flow", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.GEMINI_API_KEY = "AIzaTestFakeSecretKeyForE2ETestsOnly987654";
    process.env.GEMINI_MODEL = "gemini-2.5-flash";
    process.env.GEMINI_FALLBACK_MODEL = "gemini-3.5-flash";
    process.env.JWT_SECRET = "test-jwt-secret-that-is-plenty-long-for-e2e-tests";
    process.env.DATABASE_PATH = ":memory:";
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    vi.restoreAllMocks();
  });

  it("extracts a >50k char multi-page PDF and processes all chunks for analyze, quiz, and flashcards", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "studymate-test-"));
    process.env.DATABASE_PATH = path.join(tmpDir, "test.db");

    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { pages, unitMarkers } = makeLongSyllabusPages(5);
    const pdfBuffer = buildTestPdf(pages);

    const extracted = await extractPdfText(pdfBuffer);
    expect(extracted.pageCount).toBe(20);
    expect(extracted.charCount).toBeGreaterThan(50000);
    expect(extracted.text).toContain(unitMarkers[0]);
    expect(extracted.text).toContain(unitMarkers[4]);

    // Import createApp AFTER env and dotenv mock are ready
    const { createApp } = await import("../../server/index.js");
    const app = createApp();
    const server = await new Promise<import("node:http").Server>((resolve) => {
      const s = app.listen(0, "127.0.0.1", () => resolve(s));
    });

    try {
      const addr = server.address();
      const port = typeof addr === "object" && addr ? addr.port : 0;
      const base = `http://127.0.0.1:${port}`;

      // 1. Auth gate check (must reject unauthenticated requests)
      const unauth = await fetch(`${base}/api/analyze`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ syllabusText: extracted.text, subject: "Algorithms" }),
      });
      expect(unauth.status).toBe(401);

      // 2. Sign up a test user
      const signup = await fetch(`${base}/api/auth/signup`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "student@example.com", password: "Password123" }),
      });
      expect(signup.status).toBe(201);
      const cookie = (signup.headers.get("set-cookie") ?? "").split(";")[0];
      expect(cookie).toBeTruthy();

      // 3. Upload the real long PDF via /api/upload
      const form = new FormData();
      form.append("file", new Blob([pdfBuffer], { type: "application/pdf" }), "long-syllabus.pdf");
      const uploadRes = await fetch(`${base}/api/upload`, {
        method: "POST",
        headers: { Cookie: cookie },
        body: form,
      });
      expect(uploadRes.status).toBe(200);
      const uploaded = await uploadRes.json();
      expect(uploaded.charCount).toBeGreaterThan(50000);
      expect(uploaded.charCount).toBeLessThanOrEqual(80000);

      // 4. Mock Gemini to return section-specific topics & questions (with one intentional duplicate)
      let analyzeCalls = 0;
      mockGenerateContent.mockImplementation(async ({ contents }) => {
        const match = String(contents).match(/Part (\d+) of (\d+)/);
        const partNum = match ? Number(match[1]) : ++analyzeCalls;
        return {
          text: JSON.stringify({
            topics: [
              {
                id: "topic-1",
                title: `Unit ${partNum} Core Concept`,
                priority: partNum % 2 === 0 ? "High" : "Medium",
                reason: `Important in part ${partNum}.`,
                summary: `Summary for part ${partNum}.`,
                points: [`Key point ${partNum}A`, `Key point ${partNum}B`],
              },
              {
                id: "topic-2",
                title: "Complexity Analysis",
                priority: partNum === 5 ? "High" : "Low",
                reason: `Seen in part ${partNum}.`,
                summary: "Shared topic across sections.",
                points: [`Big-O part ${partNum}`],
              },
            ],
            studyGuide: [
              {
                topicId: "topic-1",
                order: 1,
                title: `Unit ${partNum} Core Concept`,
                priority: partNum % 2 === 0 ? "High" : "Medium",
                estimatedTime: "45 mins",
                tips: `Revise part ${partNum}.`,
              },
            ],
            expectedQuestions: [
              {
                id: "eq-1",
                question: `Explain the main theorem from part ${partNum}?`,
                topicTitle: `Unit ${partNum} Core Concept`,
                priority: partNum % 2 === 0 ? "High" : "Medium",
                marks: 10,
                type: "Long Answer",
              },
            ],
          }),
        };
      });

      const analyzeRes = await fetch(`${base}/api/analyze`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: cookie },
        body: JSON.stringify({
          syllabusText: uploaded.text,
          subject: "Algorithms",
          kind: "college",
          course: "CSE",
          degree: "BE",
        }),
      });
      expect(analyzeRes.status).toBe(200);
      const analysis = await analyzeRes.json();

      // Should have processed all chunks (at least 5 for >50k chars)
      const chunkCalls = mockGenerateContent.mock.calls.length;
      expect(chunkCalls).toBeGreaterThanOrEqual(5);

      // Duplicate "Complexity Analysis" merged into 1 entry and upgraded to High
      const complexityMatches = analysis.topics.filter(
        (t: { title: string }) => t.title === "Complexity Analysis",
      );
      expect(complexityMatches).toHaveLength(1);
      expect(complexityMatches[0].priority).toBe("High");

      // Priorities strictly High -> Medium -> Low and all IDs unique
      const rank: Record<string, number> = { High: 0, Medium: 1, Low: 2 };
      for (let i = 1; i < analysis.topics.length; i += 1) {
        expect(rank[analysis.topics[i].priority]).toBeGreaterThanOrEqual(
          rank[analysis.topics[i - 1].priority],
        );
      }
      expect(new Set(analysis.topics.map((t: { id: string }) => t.id)).size).toBe(
        analysis.topics.length,
      );
      expect(analysis.studyGuide.map((g: { topicId: string }) => g.topicId)).toEqual(
        analysis.topics.map((t: { id: string }) => t.id),
      );

      // 5. Quiz covers multiple sections across the full syllabus
      mockGenerateContent.mockReset();
      mockGenerateContent.mockImplementation(async ({ contents }) => {
        const match = String(contents).match(/Part (\d+) of (\d+)/);
        const partNum = match ? Number(match[1]) : 1;
        return {
          text: JSON.stringify({
            questions: [
              {
                id: "q-1",
                topicTitle: `Unit ${partNum} Core Concept`,
                question: `MCQ from part ${partNum}?`,
                options: ["Opt A", "Opt B", "Opt C", "Opt D"],
                answer: partNum % 4,
                explanation: `Explanation ${partNum}.`,
              },
            ],
          }),
        };
      });

      const quizRes = await fetch(`${base}/api/quiz`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: cookie },
        body: JSON.stringify({
          syllabusText: uploaded.text,
          subject: "Algorithms",
          topics: analysis.topics,
          count: 5,
        }),
      });
      expect(quizRes.status).toBe(200);
      const quizData = await quizRes.json();
      expect(quizData.questions).toHaveLength(5);
      expect(new Set(quizData.questions.map((q: { id: string }) => q.id)).size).toBe(5);
      expect(quizData.questions.some((q: { question: string }) => q.question.includes("part 5"))).toBe(
        true,
      );

      // 6. Flashcards cover multiple sections across the full syllabus
      mockGenerateContent.mockReset();
      mockGenerateContent.mockImplementation(async ({ contents }) => {
        const match = String(contents).match(/Part (\d+) of (\d+)/);
        const partNum = match ? Number(match[1]) : 1;
        return {
          text: JSON.stringify({
            flashcards: [
              {
                id: "fc-1",
                topicTitle: `Unit ${partNum} Core Concept`,
                priority: partNum % 2 === 0 ? "High" : "Medium",
                front: `Concept from part ${partNum}`,
                back: `Answer for part ${partNum}`,
                hint: `Hint ${partNum}`,
              },
            ],
          }),
        };
      });

      const fcRes = await fetch(`${base}/api/flashcards`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: cookie },
        body: JSON.stringify({
          syllabusText: uploaded.text,
          subject: "Algorithms",
          topics: analysis.topics,
          count: 5,
        }),
      });
      expect(fcRes.status).toBe(200);
      const fcData = await fcRes.json();
      expect(fcData.flashcards).toHaveLength(5);
      expect(new Set(fcData.flashcards.map((c: { id: string }) => c.id)).size).toBe(5);
      expect(fcData.flashcards.some((c: { front: string }) => c.front.includes("part 5"))).toBe(
        true,
      );

      // 7. Save analyzed subject + quiz + flashcards into SQLite (verifies Zod limits pass!)
      const saveRes = await fetch(`${base}/api/subjects`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: cookie },
        body: JSON.stringify({
          name: "Algorithms",
          kind: "college",
          course: "CSE",
          degree: "BE",
          examInDays: 14,
          fileName: uploaded.fileName,
          syllabusId: uploaded.id,
          syllabusText: uploaded.text,
          topics: analysis.topics,
          studyGuide: analysis.studyGuide,
          expectedQuestions: analysis.expectedQuestions,
          quiz: quizData.questions,
          flashcards: fcData.flashcards,
          isGenerated: true,
        }),
      });
      expect(saveRes.status).toBe(201);

      // 8. Verify logs never leaked the API key
      const allWarnings = warnSpy.mock.calls.flat().join(" ");
      expect(allWarnings).not.toContain(process.env.GEMINI_API_KEY);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      try {
        const { getDb } = await import("../../server/db.js");
        getDb().close();
      } catch {
        // Ignore close errors in cleanup
      }
      try {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      } catch {
        // Windows may hold WAL handle briefly after close
      }
    }
  }, 15000);
});
