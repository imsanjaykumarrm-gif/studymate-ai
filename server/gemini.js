import { GoogleGenAI } from "@google/genai";

export const DEFAULT_GEMINI_MODEL = "gemini-2.5-flash";

export function getGeminiModel() {
  const configured = process.env.GEMINI_MODEL?.trim();
  return configured || DEFAULT_GEMINI_MODEL;
}

export function isGeminiConfigured() {
  return Boolean(process.env.GEMINI_API_KEY?.trim());
}

/** Remove any accidental occurrences of the API key from strings before logging or returning. */
export function sanitizeSecret(text) {
  const key = process.env.GEMINI_API_KEY?.trim();
  let result = String(text ?? "Unknown error");
  if (key && key.length >= 6) {
    result = result.split(key).join("[REDACTED]");
  }
  result = result.replace(/AIza[0-9A-Za-z_-]{20,}/g, "[REDACTED]");
  return result;
}

export class AiServiceError extends Error {
  constructor(message, statusCode = 500) {
    super(message);
    this.name = "AiServiceError";
    this.statusCode = statusCode;
  }
}

function getClient() {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new AiServiceError(
      "Gemini API key is not configured. Copy .env.example to .env, add your GEMINI_API_KEY, and restart the server.",
      503,
    );
  }
  return new GoogleGenAI({ apiKey });
}

function mapGeminiError(error) {
  if (error instanceof AiServiceError) return error;

  const status = error?.status ?? error?.statusCode;
  const raw = sanitizeSecret(error?.message ?? "").toLowerCase();

  if (status === 401 || status === 403 || raw.includes("api key") || raw.includes("permission")) {
    return new AiServiceError(
      "The Gemini API key appears invalid or lacks permission. Please verify GEMINI_API_KEY in your .env file.",
      401,
    );
  }
  if (status === 429 || raw.includes("quota") || raw.includes("rate limit") || raw.includes("resource_exhausted")) {
    return new AiServiceError(
      "Gemini API rate limit or quota reached. Please wait a moment and try again.",
      429,
    );
  }
  if (status === 404 || raw.includes("model") && raw.includes("not found")) {
    return new AiServiceError(
      `The configured Gemini model ("${getGeminiModel()}") was not found. Leave GEMINI_MODEL empty to use ${DEFAULT_GEMINI_MODEL}, or set a valid model name in .env.`,
      502,
    );
  }
  if (raw.includes("safety") || raw.includes("blocked")) {
    return new AiServiceError(
      "The AI could not respond to that request due to content safety filters. Try rephrasing your prompt.",
      400,
    );
  }
  if (raw.includes("fetch failed") || raw.includes("enotfound") || raw.includes("etimedout") || raw.includes("network")) {
    return new AiServiceError(
      "Could not reach the Google Gemini API. Please check your internet connection and try again.",
      503,
    );
  }

  return new AiServiceError(
    "The AI service encountered an error while generating a response. Please try again.",
    502,
  );
}

export async function generateText({ systemInstruction, contents, temperature = 0.4, maxOutputTokens = 2048 }) {
  const ai = getClient();
  const model = getGeminiModel();

  try {
    const response = await ai.models.generateContent({
      model,
      contents,
      config: {
        systemInstruction,
        temperature,
        maxOutputTokens,
      },
    });
    const text = response?.text?.trim();
    if (!text) {
      throw new AiServiceError("The AI returned an empty response. Please try again.", 502);
    }
    return text;
  } catch (error) {
    throw mapGeminiError(error);
  }
}

function extractJson(raw) {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;

  try {
    return JSON.parse(candidate);
  } catch {
    const firstBrace = candidate.indexOf("{");
    const lastBrace = candidate.lastIndexOf("}");
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      return JSON.parse(candidate.slice(firstBrace, lastBrace + 1));
    }
    const firstBracket = candidate.indexOf("[");
    const lastBracket = candidate.lastIndexOf("]");
    if (firstBracket !== -1 && lastBracket > firstBracket) {
      return JSON.parse(candidate.slice(firstBracket, lastBracket + 1));
    }
    throw new Error("Could not parse JSON from AI response.");
  }
}

export async function generateJson({ systemInstruction, prompt, temperature = 0.3, maxOutputTokens = 8192 }) {
  const ai = getClient();
  const model = getGeminiModel();

  try {
    const response = await ai.models.generateContent({
      model,
      contents: prompt,
      config: {
        systemInstruction,
        temperature,
        maxOutputTokens,
        responseMimeType: "application/json",
      },
    });

    const raw = response?.text?.trim();
    if (!raw) {
      throw new AiServiceError("The AI returned an empty response. Please try again.", 502);
    }

    try {
      return extractJson(raw);
    } catch {
      throw new AiServiceError(
        "The AI returned an unexpected format. Please try generating again.",
        502,
      );
    }
  } catch (error) {
    throw mapGeminiError(error);
  }
}
