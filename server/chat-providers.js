import { splitTextIntoChunks } from "./chunking.js";
import {
  AiServiceError,
  generateText as generateGeminiText,
  isAuthOrConfigError,
  isGeminiConfigured,
  isSafetyError,
  sanitizeSecret as sanitizeGeminiSecret,
} from "./gemini.js";

export const CHAT_PROVIDERS = ["gemini", "groq", "ollama"];
export const DEFAULT_CHAT_PROVIDER = "gemini";

export const GROQ_API_URL = "https://api.groq.com/openai/v1/chat/completions";
export const OLLAMA_API_URL = "http://localhost:11434/api/chat";
export const OLLAMA_DEFAULT_BASE_URL = "http://localhost:11434";
const OLLAMA_CHECK_TTL_MS = 30_000;
const OLLAMA_CHECK_TIMEOUT_MS = 800;

let ollamaStatusCache = { checkedAt: 0, available: false, baseUrl: "" };

export const DEFAULT_GROQ_MODEL = "llama-3.1-8b-instant";
export const DEFAULT_OLLAMA_MODEL = "llama3.2";

export const OLLAMA_NUM_CTX = 8192;

// Token budgets (conservative ~4 chars/token approximation)
export const GROQ_MAX_INPUT_TOKENS = 4000;
export const GROQ_MAX_OUTPUT_TOKENS = 1024;
export const OLLAMA_MAX_INPUT_TOKENS = 6000;
export const OLLAMA_MAX_OUTPUT_TOKENS = 1536;
export const GEMINI_MAX_SYLLABUS_CHARS = 45000;
export const GEMINI_MAX_OUTPUT_TOKENS = 2048;

const CHARS_PER_TOKEN = 3.5;

const STOPWORDS = new Set([
  "the",
  "and",
  "for",
  "with",
  "what",
  "how",
  "why",
  "when",
  "where",
  "which",
  "who",
  "whom",
  "this",
  "that",
  "these",
  "those",
  "from",
  "into",
  "about",
  "your",
  "you",
  "are",
  "was",
  "were",
  "will",
  "would",
  "could",
  "should",
  "can",
  "may",
  "might",
  "does",
  "did",
  "have",
  "has",
  "had",
  "been",
  "being",
  "not",
  "but",
  "also",
  "just",
  "please",
  "help",
  "tell",
  "give",
  "show",
  "list",
  "explain",
  "syllabus",
  "topic",
  "topics",
  "briefly",
  "simple",
  "simply",
]);

const OVERVIEW_PATTERNS = [
  /\bsummariz/i,
  /\bsummar(?:y|ise)/i,
  /\boverview\b/i,
  /\bwhat should i study first\b/i,
  /\bstudy first\b/i,
  /\bimportant questions\b/i,
  /\beach topic\b/i,
  /\ball topics\b/i,
  /\bstudy plan\b/i,
  /\bpriority\b/i,
];

export function estimateTokens(text) {
  const str = String(text ?? "");
  if (!str) return 0;
  return Math.ceil(str.length / CHARS_PER_TOKEN);
}

export function tokensToChars(tokens) {
  return Math.max(0, Math.floor(tokens * CHARS_PER_TOKEN));
}

export function getGroqModel() {
  return process.env.GROQ_MODEL?.trim() || DEFAULT_GROQ_MODEL;
}

export function getOllamaModel() {
  return process.env.OLLAMA_MODEL?.trim() || DEFAULT_OLLAMA_MODEL;
}

export function getOllamaBaseUrl() {
  const configured = process.env.OLLAMA_URL?.trim();
  if (configured) {
    return configured.replace(/\/+$/, "");
  }
  return OLLAMA_DEFAULT_BASE_URL;
}

export function getOllamaChatUrl() {
  const configured = process.env.OLLAMA_URL?.trim();
  if (configured) {
    return `${configured.replace(/\/+$/, "")}/api/chat`;
  }
  return OLLAMA_API_URL;
}

export function isGroqConfigured() {
  return Boolean(process.env.GROQ_API_KEY?.trim());
}

/**
 * Check whether Ollama is reachable right now (cached briefly so repeated requests stay fast).
 * Returns false immediately on Render when OLLAMA_URL is not explicitly configured.
 */
export async function isOllamaAvailable({ force = false } = {}) {
  const explicitUrl = process.env.OLLAMA_URL?.trim();
  const isRender = process.env.RENDER === "true" || process.env.RENDER === "1";
  if (isRender && !explicitUrl) {
    return false;
  }

  const baseUrl = getOllamaBaseUrl();
  const now = Date.now();
  if (
    !force &&
    ollamaStatusCache.baseUrl === baseUrl &&
    now - ollamaStatusCache.checkedAt < OLLAMA_CHECK_TTL_MS
  ) {
    return ollamaStatusCache.available;
  }

  let available = false;
  try {
    const response = await fetch(`${baseUrl}/api/tags`, {
      method: "GET",
      signal: AbortSignal.timeout(OLLAMA_CHECK_TIMEOUT_MS),
    });
    available = response.ok;
  } catch {
    available = false;
  }

  ollamaStatusCache = { checkedAt: now, available, baseUrl };
  return available;
}

export async function getAvailableChatProviders() {
  const geminiConfigured = isGeminiConfigured();
  const groqConfigured = isGroqConfigured();
  const ollamaAvailable = await isOllamaAvailable();
  const providers = ollamaAvailable ? ["gemini", "groq", "ollama"] : ["gemini", "groq"];
  return {
    providers,
    geminiConfigured,
    groqConfigured,
    ollamaAvailable,
  };
}

/** Remove any accidental occurrences of Gemini or Groq API keys from text. */
export function sanitizeAiSecrets(text) {
  let result = sanitizeGeminiSecret(text);
  const groqKey = process.env.GROQ_API_KEY?.trim();
  if (groqKey && groqKey.length >= 6) {
    result = result.split(groqKey).join("[REDACTED]");
  }
  result = result.replace(/gsk_[0-9A-Za-z_-]{16,}/g, "[REDACTED]");
  return result;
}

function extractKeywords(text) {
  const matches = String(text ?? "")
    .toLowerCase()
    .match(/[a-z0-9]{3,}/g);
  if (!matches) return [];
  const seen = new Set();
  const keywords = [];
  for (const word of matches) {
    if (STOPWORDS.has(word) || seen.has(word)) continue;
    seen.add(word);
    keywords.push(word);
  }
  return keywords;
}

function isOverviewQuery(query) {
  const q = String(query ?? "");
  return OVERVIEW_PATTERNS.some((pattern) => pattern.test(q));
}

function trimToCleanBoundary(text, maxChars) {
  const str = String(text ?? "").trim();
  if (maxChars <= 0) return "";
  if (str.length <= maxChars) return str;

  const slice = str.slice(0, maxChars);
  const minBreak = Math.floor(maxChars * 0.6);
  const breakIdx = Math.max(
    slice.lastIndexOf("\n\n"),
    slice.lastIndexOf("\n"),
    slice.lastIndexOf(". "),
    slice.lastIndexOf(" "),
  );
  if (breakIdx >= minBreak) {
    return slice.slice(0, breakIdx).trim();
  }
  return slice.trim();
}

/**
 * Select the most relevant portions of the syllabus to fit within `maxChars`.
 * - If the whole syllabus fits, returns it verbatim.
 * - For broad overview queries (or no keyword matches), picks evenly spaced chunks
 *   across the syllabus (beginning, middle, end).
 * - For specific questions, scores chunks by query keyword overlap (plus matching topic terms).
 */
export function selectRelevantSyllabus(syllabusText, query, topics = [], maxChars = 6000) {
  const cleaned = String(syllabusText ?? "").trim();
  if (!cleaned || maxChars <= 0) return "";
  if (cleaned.length <= maxChars) return cleaned;

  const separator = "\n\n[...]\n\n";
  const targetChunkSize = Math.max(400, Math.min(1200, Math.floor(maxChars / 4)));
  const chunks = splitTextIntoChunks(cleaned, targetChunkSize);

  if (chunks.length <= 1) {
    return trimToCleanBoundary(cleaned, maxChars);
  }

  const keywords = extractKeywords(query);
  const relatedTopicKeywords = [];
  if (keywords.length > 0 && Array.isArray(topics)) {
    for (const topic of topics) {
      const topicText = [topic?.title, topic?.summary, ...(topic?.points ?? [])]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      if (keywords.some((kw) => topicText.includes(kw))) {
        relatedTopicKeywords.push(...extractKeywords(topic?.title ?? ""));
      }
    }
  }

  const queryLower = String(query ?? "").toLowerCase().trim();
  const scored = chunks.map((chunk, index) => {
    const lower = chunk.toLowerCase();
    let score = 0;

    for (const kw of keywords) {
      const re = new RegExp(`\\b${kw.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "g");
      const count = (lower.match(re) ?? []).length;
      if (count > 0) {
        score += 3 + Math.min(count - 1, 5);
      }
    }

    for (const kw of relatedTopicKeywords) {
      if (lower.includes(kw)) score += 1;
    }

    if (queryLower.length >= 6 && lower.includes(queryLower)) {
      score += 8;
    }

    return { index, chunk, score };
  });

  const hasSpecificMatches =
    !isOverviewQuery(query) && scored.some((item) => item.score > 0);

  const selectedIndices = [];
  let usedChars = 0;

  if (hasSpecificMatches) {
    const ranked = [...scored].sort((a, b) => b.score - a.score || a.index - b.index);
    for (const item of ranked) {
      if (item.score <= 0 && selectedIndices.length > 0) break;
      const addedLen = item.chunk.length + (selectedIndices.length > 0 ? separator.length : 0);
      if (usedChars + addedLen <= maxChars) {
        selectedIndices.push(item.index);
        usedChars += addedLen;
      } else if (selectedIndices.length === 0) {
        return trimToCleanBoundary(item.chunk, maxChars);
      }
    }
  } else {
    // Spread picks evenly across the syllabus (always including the start if room allows)
    const maxSlots = Math.max(1, Math.floor((maxChars + separator.length) / (targetChunkSize + separator.length)));
    const candidateOrder = [];
    if (maxSlots >= chunks.length) {
      for (let i = 0; i < chunks.length; i += 1) candidateOrder.push(i);
    } else if (maxSlots === 1) {
      candidateOrder.push(0);
    } else {
      for (let slot = 0; slot < maxSlots; slot += 1) {
        const idx = Math.round((slot * (chunks.length - 1)) / (maxSlots - 1));
        if (!candidateOrder.includes(idx)) candidateOrder.push(idx);
      }
    }

    for (const idx of candidateOrder) {
      const chunk = chunks[idx];
      const addedLen = chunk.length + (selectedIndices.length > 0 ? separator.length : 0);
      if (usedChars + addedLen <= maxChars) {
        selectedIndices.push(idx);
        usedChars += addedLen;
      } else if (selectedIndices.length === 0) {
        return trimToCleanBoundary(chunk, maxChars);
      }
    }
  }

  selectedIndices.sort((a, b) => a - b);
  const combined = selectedIndices.map((idx) => chunks[idx]).join(separator);
  return combined.length <= maxChars ? combined : trimToCleanBoundary(combined, maxChars);
}

/**
 * Format and trim extracted topics to fit within `maxChars`, prioritizing query matches and High priority.
 */
export function buildTopicSummary(topics = [], query = "", maxChars = 0) {
  if (!Array.isArray(topics) || topics.length === 0) return "";

  const priorityRank = { High: 0, Medium: 1, Low: 2 };
  const keywords = extractKeywords(query);

  const items = topics.map((t, originalIndex) => {
    const line = `${originalIndex + 1}. ${t.title} (${t.priority ?? "Medium"} priority)${
      t.summary ? ` - ${t.summary}` : ""
    }`;
    const lower = line.toLowerCase();
    const relevance = keywords.reduce((sum, kw) => (lower.includes(kw) ? sum + 1 : sum), 0);
    return {
      originalIndex,
      priority: priorityRank[t.priority] ?? 1,
      relevance,
      line,
      shortLine: `${originalIndex + 1}. ${t.title} (${t.priority ?? "Medium"} priority)`,
    };
  });

  if (!maxChars || maxChars <= 0) {
    return items.map((item) => item.line).join("\n");
  }

  const fullText = items.map((item) => item.line).join("\n");
  if (fullText.length <= maxChars) return fullText;

  // Prefer relevant topics first, then High priority
  const ranked = [...items].sort(
    (a, b) => b.relevance - a.relevance || a.priority - b.priority || a.originalIndex - b.originalIndex,
  );

  const chosen = [];
  let used = 0;
  for (const item of ranked) {
    const candidate = item.line.length <= 280 ? item.line : item.shortLine;
    const cost = candidate.length + (chosen.length > 0 ? 1 : 0);
    if (used + cost <= maxChars) {
      chosen.push({ index: item.originalIndex, text: candidate });
      used += cost;
    } else if (used + item.shortLine.length + (chosen.length > 0 ? 1 : 0) <= maxChars) {
      chosen.push({ index: item.originalIndex, text: item.shortLine });
      used += item.shortLine.length + (chosen.length > 0 ? 1 : 0);
    }
  }

  chosen.sort((a, b) => a.index - b.index);
  return chosen.map((c) => c.text).join("\n");
}

/**
 * Trim recent conversation messages to fit within `maxMessages` and `maxChars`.
 */
export function selectRecentHistory(history = [], maxMessages = 16, maxChars = 0) {
  if (!Array.isArray(history) || history.length === 0) return [];
  const sliced = history.slice(-maxMessages).map((item) => ({
    role: item.role === "user" ? "user" : "assistant",
    content: String(item.text ?? "").trim(),
  })).filter((item) => item.content.length > 0);

  if (!maxChars || maxChars <= 0) return sliced;

  const picked = [];
  let used = 0;
  for (let i = sliced.length - 1; i >= 0; i -= 1) {
    const msg = sliced[i];
    const cost = msg.content.length + 12;
    if (used + cost <= maxChars) {
      picked.push(msg);
      used += cost;
    } else if (picked.length === 0 && maxChars > 80) {
      picked.push({
        role: msg.role,
        content: trimToCleanBoundary(msg.content, maxChars - 12),
      });
      break;
    } else {
      break;
    }
  }

  return picked.reverse();
}

/**
 * Build the shared system instruction used by Gemini, Groq, and Ollama so all three
 * follow the exact same syllabus and academic-only rules.
 */
export function buildChatSystemInstruction({
  subject = "",
  levelLabel = "College student",
  hasSyllabus = false,
  syllabusExcerpt = "",
  topicSummary = "",
}) {
  return `You are Smart Study Material AI, a friendly, clear academic study tutor.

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
${hasSyllabus ? `\nUploaded Syllabus Text:\n"""\n${syllabusExcerpt}\n"""` : "\nNote: No syllabus PDF has been uploaded for this subject yet."}
${topicSummary ? `\nExtracted Important Topics:\n${topicSummary}` : ""}`;
}

/**
 * Build a token-budgeted chat prompt payload (systemInstruction + recent history)
 * for Groq (~4,000 input tokens) or Ollama (~6,000 input tokens inside num_ctx 8192).
 */
export function buildBudgetedChatContext({
  message,
  history = [],
  syllabusText = "",
  subject = "",
  levelLabel = "College student",
  topics = [],
  maxInputTokens,
  maxHistoryMessages,
  maxHistoryTokens,
  maxTopicTokens,
}) {
  const hasSyllabus = syllabusText.length > 0;
  const maxTotalChars = tokensToChars(maxInputTokens);

  const messageCost = message.length + 20;
  const baseHeader = buildChatSystemInstruction({
    subject,
    levelLabel,
    hasSyllabus,
    syllabusExcerpt: "",
    topicSummary: "",
  });
  const baseCost = baseHeader.length + 20;

  let remainingChars = Math.max(0, maxTotalChars - baseCost - messageCost);

  // 1. Reserve room for recent messages
  const historyCap = Math.min(tokensToChars(maxHistoryTokens), Math.floor(remainingChars * 0.3));
  const trimmedHistory = selectRecentHistory(history, maxHistoryMessages, historyCap);
  const historyCost = trimmedHistory.reduce((sum, m) => sum + m.content.length + 12, 0);
  remainingChars = Math.max(0, remainingChars - historyCost);

  // 2. Reserve room for concise topic summaries
  const topicCap = hasSyllabus
    ? Math.min(tokensToChars(maxTopicTokens), Math.floor(remainingChars * 0.25))
    : Math.min(tokensToChars(maxTopicTokens), remainingChars);
  const topicSummary = buildTopicSummary(topics, message, topicCap);
  const topicCost = topicSummary ? topicSummary.length + 32 : 0;
  remainingChars = Math.max(0, remainingChars - topicCost);

  // 3. Give remaining budget to the most relevant syllabus excerpts
  const syllabusExcerpt = hasSyllabus
    ? selectRelevantSyllabus(syllabusText, message, topics, remainingChars)
    : "";

  const systemInstruction = buildChatSystemInstruction({
    subject,
    levelLabel,
    hasSyllabus,
    syllabusExcerpt,
    topicSummary,
  });

  const estimatedInputTokens =
    estimateTokens(systemInstruction) +
    trimmedHistory.reduce((sum, m) => sum + estimateTokens(m.content) + 4, 0) +
    estimateTokens(message) +
    4;

  return {
    systemInstruction,
    history: trimmedHistory,
    syllabusExcerpt,
    topicSummary,
    estimatedInputTokens,
  };
}

function mapGeminiChatError(error) {
  if (!isGeminiConfigured()) {
    return new AiServiceError(
      "Gemini isn't set up yet. Add GEMINI_API_KEY to your .env file and restart the server, or switch to Groq or Ollama.",
      503,
    );
  }
  if (isAuthOrConfigError(error)) {
    return new AiServiceError(
      "Gemini couldn't verify its server configuration right now. Check GEMINI_API_KEY in .env, or switch to Groq or Ollama.",
      503,
    );
  }
  if (isSafetyError(error)) {
    return new AiServiceError(
      "Gemini couldn't answer that request. Try rephrasing your question, or switch to Groq or Ollama.",
      400,
    );
  }
  return new AiServiceError(
    "Gemini is busy or has reached its limit right now. Please try again in a minute, or switch to Groq or Ollama.",
    503,
  );
}

async function callGeminiChat({ message, history, syllabusText, subject, levelLabel, topics }) {
  if (!isGeminiConfigured()) {
    throw new AiServiceError(
      "Gemini isn't set up yet. Add GEMINI_API_KEY to your .env file and restart the server, or switch to Groq or Ollama.",
      503,
    );
  }

  const hasSyllabus = syllabusText.length > 0;
  const topicSummary = buildTopicSummary(topics, message, 0);
  const systemInstruction = buildChatSystemInstruction({
    subject,
    levelLabel,
    hasSyllabus,
    syllabusExcerpt: hasSyllabus ? syllabusText.slice(0, GEMINI_MAX_SYLLABUS_CHARS) : "",
    topicSummary,
  });

  const contents = [
    ...history.slice(-16).map((item) => ({
      role: item.role === "user" ? "user" : "model",
      parts: [{ text: item.text }],
    })),
    { role: "user", parts: [{ text: message }] },
  ];

  try {
    return await generateGeminiText({
      systemInstruction,
      contents,
      temperature: 0.4,
      maxOutputTokens: GEMINI_MAX_OUTPUT_TOKENS,
    });
  } catch (error) {
    throw mapGeminiChatError(error);
  }
}

async function callGroqChat({ message, history, syllabusText, subject, levelLabel, topics }) {
  const apiKey = process.env.GROQ_API_KEY?.trim();
  if (!apiKey) {
    throw new AiServiceError(
      "Groq isn't set up yet. Add GROQ_API_KEY to your .env file and restart the server, or switch to Gemini or Ollama.",
      503,
    );
  }

  const model = getGroqModel();
  const budgeted = buildBudgetedChatContext({
    message,
    history,
    syllabusText,
    subject,
    levelLabel,
    topics,
    maxInputTokens: GROQ_MAX_INPUT_TOKENS,
    maxHistoryMessages: 6,
    maxHistoryTokens: 800,
    maxTopicTokens: 600,
  });

  const messages = [
    { role: "system", content: budgeted.systemInstruction },
    ...budgeted.history,
    { role: "user", content: message },
  ];

  let response;
  try {
    response = await fetch(GROQ_API_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        messages,
        temperature: 0.4,
        max_tokens: GROQ_MAX_OUTPUT_TOKENS,
      }),
      signal: AbortSignal.timeout(30_000),
    });
  } catch (error) {
    const isTimeout = error?.name === "TimeoutError" || error?.name === "AbortError";
    console.warn(`[groq] ${isTimeout ? "request timed out" : "network error"}`);
    throw new AiServiceError(
      isTimeout
        ? "Groq took too long to respond. Please try again, or switch to Gemini or Ollama."
        : "Groq couldn't be reached right now. Please try again in a moment, or switch to Gemini or Ollama.",
      isTimeout ? 504 : 503,
    );
  }

  if (!response.ok) {
    const status = response.status;
    console.warn(`[groq] upstream error (${status}) on ${model}`);

    if (status === 401 || status === 403) {
      throw new AiServiceError(
        "Groq couldn't verify its server configuration. Check GROQ_API_KEY in .env, or switch to Gemini or Ollama.",
        503,
      );
    }
    if (status === 429) {
      throw new AiServiceError(
        "Groq has reached its free limit right now. Please wait a minute and try again, or switch to Gemini or Ollama.",
        429,
      );
    }
    if (status === 413 || status === 400) {
      let bodyText = "";
      try {
        bodyText = sanitizeAiSecrets(await response.text()).toLowerCase();
      } catch {
        bodyText = "";
      }
      if (
        status === 413 ||
        bodyText.includes("token") ||
        bodyText.includes("context") ||
        bodyText.includes("too large") ||
        bodyText.includes("request too large")
      ) {
        throw new AiServiceError(
          "This message is too long for Groq's free limit. Try starting a new chat, asking a shorter question, or switching to Gemini or Ollama.",
          400,
        );
      }
      throw new AiServiceError(
        "Groq couldn't answer that request right now. Try rephrasing your question, or switch to Gemini or Ollama.",
        400,
      );
    }
    if (status === 404) {
      throw new AiServiceError(
        "The configured Groq model isn't available right now. Check GROQ_MODEL in .env, or switch to Gemini or Ollama.",
        503,
      );
    }
    throw new AiServiceError(
      "Groq is busy right now. Please try again in a minute, or switch to Gemini or Ollama.",
      503,
    );
  }

  let data;
  try {
    data = await response.json();
  } catch {
    console.warn("[groq] invalid JSON response");
    throw new AiServiceError(
      "Groq returned an unexpected response. Please try again, or switch to Gemini or Ollama.",
      503,
    );
  }

  const reply = String(data?.choices?.[0]?.message?.content ?? "").trim();
  if (!reply) {
    throw new AiServiceError(
      "Groq didn't return an answer. Please try again, or switch to Gemini or Ollama.",
      503,
    );
  }

  return reply;
}

async function callOllamaChat({ message, history, syllabusText, subject, levelLabel, topics }) {
  const model = getOllamaModel();
  const budgeted = buildBudgetedChatContext({
    message,
    history,
    syllabusText,
    subject,
    levelLabel,
    topics,
    maxInputTokens: OLLAMA_MAX_INPUT_TOKENS,
    maxHistoryMessages: 10,
    maxHistoryTokens: 1200,
    maxTopicTokens: 900,
  });

  const messages = [
    { role: "system", content: budgeted.systemInstruction },
    ...budgeted.history,
    { role: "user", content: message },
  ];

  let response;
  try {
    response = await fetch(getOllamaChatUrl(), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        stream: false,
        options: {
          num_ctx: OLLAMA_NUM_CTX,
          temperature: 0.4,
          num_predict: OLLAMA_MAX_OUTPUT_TOKENS,
        },
        messages,
      }),
      signal: AbortSignal.timeout(120_000),
    });
  } catch (error) {
    const isTimeout = error?.name === "TimeoutError" || error?.name === "AbortError";
    console.warn(`[ollama] ${isTimeout ? "request timed out" : "connection failed"}`);
    throw new AiServiceError(
      isTimeout
        ? "Ollama took too long to reply. Try a shorter question or a smaller model, or switch to Gemini or Groq."
        : "Ollama isn't running on this computer right now. Start Ollama and try again, or switch to Gemini or Groq.",
      isTimeout ? 504 : 503,
    );
  }

  if (!response.ok) {
    const status = response.status;
    console.warn(`[ollama] upstream error (${status}) on ${model}`);

    if (status === 404) {
      throw new AiServiceError(
        "The configured Ollama model wasn't found on this computer. Check OLLAMA_MODEL in .env and make sure the model is pulled, or switch to Gemini or Groq.",
        503,
      );
    }
    throw new AiServiceError(
      "Ollama couldn't reply right now. Make sure it's running with enough memory, or switch to Gemini or Groq.",
      503,
    );
  }

  let data;
  try {
    data = await response.json();
  } catch {
    console.warn("[ollama] invalid JSON response");
    throw new AiServiceError(
      "Ollama returned an unexpected response. Please try again, or switch to Gemini or Groq.",
      503,
    );
  }

  const reply = String(data?.message?.content ?? "").trim();
  if (!reply) {
    throw new AiServiceError(
      "Ollama didn't return an answer. Please try again, or switch to Gemini or Groq.",
      503,
    );
  }

  return reply;
}

export async function generateChatReply({
  provider = DEFAULT_CHAT_PROVIDER,
  message,
  history = [],
  syllabusText = "",
  subject = "",
  levelLabel = "College student",
  topics = [],
}) {
  const selected = CHAT_PROVIDERS.includes(provider) ? provider : DEFAULT_CHAT_PROVIDER;
  const payload = { message, history, syllabusText, subject, levelLabel, topics };

  if (selected === "groq") {
    const reply = await callGroqChat(payload);
    return { reply, provider: "groq" };
  }
  if (selected === "ollama") {
    const reply = await callOllamaChat(payload);
    return { reply, provider: "ollama" };
  }

  const reply = await callGeminiChat(payload);
  return { reply, provider: "gemini" };
}
