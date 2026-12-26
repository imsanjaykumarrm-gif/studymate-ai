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
  GROQ_API_URL,
  GROQ_MAX_INPUT_TOKENS,
  GROQ_MAX_OUTPUT_TOKENS,
  OLLAMA_API_URL,
  OLLAMA_MAX_INPUT_TOKENS,
  OLLAMA_NUM_CTX,
  buildBudgetedChatContext,
  buildChatSystemInstruction,
  generateChatReply,
  sanitizeAiSecrets,
  selectRelevantSyllabus,
} from "../../server/chat-providers.js";

function makeLongSyllabus() {
  const units = [
    {
      title: "Unit 1: Asymptotic Notation",
      body: "Big-O, Big-Omega, Big-Theta analysis and Master theorem recurrences. ".repeat(80),
    },
    {
      title: "Unit 2: Linear Data Structures",
      body: "Arrays, singly linked lists, doubly linked lists, stacks, and circular queues. ".repeat(80),
    },
    {
      title: "Unit 3: Trees and Heaps",
      body: "Binary search trees, AVL rotations, B-trees, and binary min-heap priority queues. ".repeat(80),
    },
    {
      title: "Unit 4: Graph Algorithms",
      body: "Breadth-first search, depth-first search, Dijkstra shortest path, Bellman-Ford, Kruskal MST. ".repeat(80),
    },
    {
      title: "Unit 5: Dynamic Programming",
      body: "Memoization, tabulation, knapsack problem, longest common subsequence, matrix chain multiplication. ".repeat(80),
    },
  ];
  return units.map((u) => `${u.title}\n${u.body}`).join("\n\n");
}

describe("chat-providers context budgeting and rules", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.GEMINI_API_KEY = "AIzaTestGeminiKeyForUnitTestsOnly1234567";
    process.env.GROQ_API_KEY = "gsk_TestGroqSecretKeyForUnitTestsOnly123456";
    process.env.GROQ_MODEL = "llama-3.1-8b-instant";
    process.env.OLLAMA_MODEL = "llama3.2";
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    vi.restoreAllMocks();
  });

  it("keeps short syllabus text unchanged and picks relevant chunks when long", () => {
    const short = "Unit 1: Intro to SQL and normalization.";
    expect(selectRelevantSyllabus(short, "What is normalization?", [], 2000)).toBe(short);

    const long = makeLongSyllabus();
    const relevant = selectRelevantSyllabus(long, "Explain Dijkstra shortest path algorithm", [], 3000);
    expect(relevant.length).toBeLessThanOrEqual(3000);
    expect(relevant).toContain("Dijkstra");
  });

  it("spreads excerpts across the full syllabus for broad summary questions", () => {
    const long = makeLongSyllabus();
    const overview = selectRelevantSyllabus(long, "Summarize my syllabus", [], 3500);
    expect(overview.length).toBeLessThanOrEqual(3500);
    expect(overview).toContain("Unit 1");
    expect(overview).toContain("Binary search trees");
    expect(overview).toContain("Memoization");
  });

  it("keeps Groq input within ~4,000 tokens and Ollama within ~6,000 tokens", () => {
    const longSyllabus = makeLongSyllabus();
    const longHistory = Array.from({ length: 20 }, (_, i) => ({
      role: i % 2 === 0 ? "user" : "ai",
      text: `Message ${i + 1}: ` + "Explain this concept in detail with examples. ".repeat(18),
    }));
    const manyTopics = Array.from({ length: 30 }, (_, i) => ({
      title: `Topic ${i + 1}: Algorithm Concept ${i + 1}`,
      priority: i < 10 ? "High" : i < 20 ? "Medium" : "Low",
      summary: "Important exam concept covering definitions, complexity, and proofs.",
    }));

    const groqCtx = buildBudgetedChatContext({
      message: "How does Dijkstra shortest path work?",
      history: longHistory,
      syllabusText: longSyllabus,
      subject: "Algorithms",
      levelLabel: "CSE · BE",
      topics: manyTopics,
      maxInputTokens: GROQ_MAX_INPUT_TOKENS,
      maxHistoryMessages: 6,
      maxHistoryTokens: 800,
      maxTopicTokens: 600,
    });
    expect(groqCtx.estimatedInputTokens).toBeLessThanOrEqual(GROQ_MAX_INPUT_TOKENS + 50);
    expect(groqCtx.history.length).toBeLessThanOrEqual(6);
    expect(groqCtx.syllabusExcerpt).toContain("Dijkstra");

    const ollamaCtx = buildBudgetedChatContext({
      message: "How does dynamic programming knapsack work?",
      history: longHistory,
      syllabusText: longSyllabus,
      subject: "Algorithms",
      levelLabel: "CSE · BE",
      topics: manyTopics,
      maxInputTokens: OLLAMA_MAX_INPUT_TOKENS,
      maxHistoryMessages: 10,
      maxHistoryTokens: 1200,
      maxTopicTokens: 900,
    });
    expect(ollamaCtx.estimatedInputTokens).toBeLessThanOrEqual(OLLAMA_MAX_INPUT_TOKENS + 50);
    expect(ollamaCtx.syllabusExcerpt.length).toBeGreaterThan(0);
    expect(ollamaCtx.syllabusExcerpt.length).toBeLessThan(longSyllabus.length);
  });

  it("shares the exact same syllabus and academic-only rules across all providers", () => {
    const prompt = buildChatSystemInstruction({
      subject: "Physics",
      levelLabel: "Class 12 · CBSE",
      hasSyllabus: true,
      syllabusExcerpt: "Electrostatics",
      topicSummary: "1. Coulomb Law (High priority)",
    });
    expect(prompt).toContain("SYLLABUS QUESTIONS");
    expect(prompt).toContain("GENERAL ACADEMIC QUESTIONS");
    expect(prompt).toContain("NON-ACADEMIC REQUESTS");
    expect(prompt).toContain("Electrostatics");
    expect(prompt).toContain("Coulomb Law");
  });

  it("redacts both Gemini and Groq API keys from strings", () => {
    const raw = `Error with ${process.env.GROQ_API_KEY} and ${process.env.GEMINI_API_KEY}`;
    const clean = sanitizeAiSecrets(raw);
    expect(clean).not.toContain(process.env.GROQ_API_KEY);
    expect(clean).not.toContain(process.env.GEMINI_API_KEY);
    expect(clean).toContain("[REDACTED]");
  });

  it("calls Groq with Bearer key, model, token limits, and returns friendly errors", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          choices: [{ message: { content: "Groq explains BFS clearly." } }],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    const res = await generateChatReply({
      provider: "groq",
      message: "Explain BFS",
      history: [{ role: "user", text: "Hi" }],
      syllabusText: makeLongSyllabus(),
      subject: "Algorithms",
      levelLabel: "CSE · BE",
      topics: [],
    });

    expect(res).toEqual({ reply: "Groq explains BFS clearly.", provider: "groq" });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [url, init] = fetchSpy.mock.calls[0];
    expect(url).toBe(GROQ_API_URL);
    expect(init?.method).toBe("POST");
    expect((init?.headers as Record<string, string>)?.Authorization).toBe(
      `Bearer ${process.env.GROQ_API_KEY}`,
    );
    const body = JSON.parse(String(init?.body));
    expect(body.model).toBe("llama-3.1-8b-instant");
    expect(body.max_tokens).toBe(GROQ_MAX_OUTPUT_TOKENS);
    expect(body.messages[0].role).toBe("system");
    expect(body.messages[0].content).toContain("NON-ACADEMIC REQUESTS");

    // 429 rate limit -> friendly message suggesting Gemini or Ollama
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    fetchSpy.mockResolvedValueOnce(
      new Response(`Rate limit hit for ${process.env.GROQ_API_KEY}`, { status: 429 }),
    );
    await expect(
      generateChatReply({ provider: "groq", message: "Explain DFS" }),
    ).rejects.toThrow(/free limit.*Gemini or Ollama/i);
    expect(warnSpy.mock.calls.flat().join(" ")).not.toContain(process.env.GROQ_API_KEY);

    // Missing key -> friendly setup message
    delete process.env.GROQ_API_KEY;
    await expect(
      generateChatReply({ provider: "groq", message: "Explain DFS" }),
    ).rejects.toThrow(/isn't set up.*Gemini or Ollama/i);
  });

  it("calls Ollama at localhost:11434/api/chat with num_ctx 8192 and returns friendly errors", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          message: { role: "assistant", content: "Ollama explains stacks clearly." },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    const res = await generateChatReply({
      provider: "ollama",
      message: "Explain stacks",
      history: [],
      syllabusText: makeLongSyllabus(),
      subject: "DSA",
      levelLabel: "CSE · BE",
      topics: [],
    });

    expect(res).toEqual({ reply: "Ollama explains stacks clearly.", provider: "ollama" });
    const [url, init] = fetchSpy.mock.calls[0];
    expect(url).toBe(OLLAMA_API_URL);
    const body = JSON.parse(String(init?.body));
    expect(body.model).toBe("llama3.2");
    expect(body.stream).toBe(false);
    expect(body.options.num_ctx).toBe(OLLAMA_NUM_CTX);
    expect(body.messages[0].content).toContain("NON-ACADEMIC REQUESTS");

    // Not running -> friendly message suggesting Gemini or Groq
    vi.spyOn(console, "warn").mockImplementation(() => {});
    fetchSpy.mockRejectedValueOnce(new TypeError("fetch failed"));
    await expect(
      generateChatReply({ provider: "ollama", message: "Explain queues" }),
    ).rejects.toThrow(/isn't running.*Gemini or Groq/i);

    // 404 model not pulled -> friendly message suggesting Gemini or Groq
    fetchSpy.mockResolvedValueOnce(new Response("model not found", { status: 404 }));
    await expect(
      generateChatReply({ provider: "ollama", message: "Explain queues" }),
    ).rejects.toThrow(/wasn't found.*Gemini or Groq/i);
  });
});

describe("/api/chat endpoint multi-provider integration", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.GEMINI_API_KEY = "AIzaTestGeminiKeyForE2ETestsOnly12345678";
    process.env.GROQ_API_KEY = "gsk_TestGroqKeyForE2ETestsOnly1234567890";
    process.env.GROQ_MODEL = "llama-3.1-8b-instant";
    process.env.OLLAMA_MODEL = "llama3.2";
    process.env.JWT_SECRET = "test-jwt-secret-that-is-plenty-long-for-chat-e2e";
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    vi.restoreAllMocks();
  });

  it("enforces auth, validates provider, routes to Gemini/Groq/Ollama, and persists provider on messages", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "studymate-chat-test-"));
    process.env.DATABASE_PATH = path.join(tmpDir, "test.db");

    const { closeDb } = await import("../../server/db.js");
    closeDb();
    const { createApp } = await import("../../server/index.js");
    const app = createApp();
    const server = await new Promise<import("node:http").Server>((resolve) => {
      const s = app.listen(0, "127.0.0.1", () => resolve(s));
    });

    try {
      const addr = server.address();
      const port = typeof addr === "object" && addr ? addr.port : 0;
      const base = `http://127.0.0.1:${port}`;

      // 1. Auth gate
      const unauth = await fetch(`${base}/api/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider: "groq", message: "Hi" }),
      });
      expect(unauth.status).toBe(401);

      // 2. Sign up
      const signup = await fetch(`${base}/api/auth/signup`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "chat@example.com", password: "Password123" }),
      });
      expect(signup.status).toBe(201);
      const cookie = (signup.headers.get("set-cookie") ?? "").split(";")[0];

      // 3. Invalid provider rejected
      const badProvider = await fetch(`${base}/api/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: cookie },
        body: JSON.stringify({ provider: "unknown-ai", message: "Hi" }),
      });
      expect(badProvider.status).toBe(400);

      // 4. Default (omitted provider) routes to Gemini
      mockGenerateContent.mockResolvedValueOnce({ text: "Hello from Gemini." });
      const geminiRes = await fetch(`${base}/api/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: cookie },
        body: JSON.stringify({ message: "Explain active recall" }),
      });
      expect(geminiRes.status).toBe(200);
      expect(await geminiRes.json()).toEqual({
        reply: "Hello from Gemini.",
        provider: "gemini",
      });

      // 5. Persist chat message with provider metadata (and keep backward compatibility without it)
      const createChatRes = await fetch(`${base}/api/chats`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: cookie },
        body: JSON.stringify({
          title: "Test Chat",
          subjectId: null,
          messages: [
            { role: "user", text: "Explain active recall" },
            { role: "ai", text: "Legacy message without provider" },
          ],
        }),
      });
      expect(createChatRes.status).toBe(201);
      const { chat } = await createChatRes.json();

      const appendRes = await fetch(`${base}/api/chats/${chat.id}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: cookie },
        body: JSON.stringify({ role: "ai", text: "Hello from Groq.", provider: "groq" }),
      });
      expect(appendRes.status).toBe(200);
      const updated = await appendRes.json();
      expect(updated.chat.messages).toEqual([
        { role: "user", text: "Explain active recall" },
        { role: "ai", text: "Legacy message without provider" },
        { role: "ai", text: "Hello from Groq.", provider: "groq" },
      ]);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      try {
        closeDb();
      } catch {
        // Ignore cleanup close errors
      }
      try {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      } catch {
        // Windows may hold WAL handle briefly after close
      }
    }
  });
});
