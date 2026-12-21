import { GoogleGenAI } from "@google/genai";

export const DEFAULT_GEMINI_MODEL = "gemini-2.5-flash";
export const DEFAULT_GEMINI_FALLBACK_MODEL = "gemini-3.5-flash";
export const BUSY_ERROR_MESSAGE = "The AI is busy right now. Please try again in a minute.";

export const MAX_FORMAT_RETRIES = 2;
export const MAX_TRANSIENT_RETRIES = 2;
export const TRANSIENT_RETRY_DELAYS_MS = [1000, 2500];

export function getGeminiModel() {
  const configured = process.env.GEMINI_MODEL?.trim();
  return configured || DEFAULT_GEMINI_MODEL;
}

export function getGeminiFallbackModel() {
  const configured = process.env.GEMINI_FALLBACK_MODEL;
  if (configured !== undefined) {
    return configured.trim();
  }
  return DEFAULT_GEMINI_FALLBACK_MODEL;
}

function getModelChain() {
  const primary = getGeminiModel();
  const fallback = getGeminiFallbackModel();
  if (fallback && fallback !== primary) {
    return [primary, fallback];
  }
  return [primary];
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

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getErrorStatus(error) {
  const status = Number(error?.status ?? error?.statusCode ?? 0);
  return Number.isFinite(status) ? status : 0;
}

export function isAuthOrConfigError(error) {
  if (error instanceof AiServiceError && (error.statusCode === 401 || error.statusCode === 403)) {
    return true;
  }
  const status = getErrorStatus(error);
  const raw = sanitizeSecret(error?.message ?? "").toLowerCase();
  return status === 401 || status === 403 || raw.includes("api key") || raw.includes("permission");
}

export function isSafetyError(error) {
  const raw = sanitizeSecret(error?.message ?? "").toLowerCase();
  return raw.includes("safety") || raw.includes("blocked");
}

export function isRetryableTransientError(error) {
  const status = getErrorStatus(error);
  if (status === 429 || status === 503) return true;
  const raw = sanitizeSecret(error?.message ?? "").toLowerCase();
  return (
    raw.includes("overloaded") ||
    raw.includes("503") ||
    raw.includes("429") ||
    raw.includes("unavailable") ||
    raw.includes("resource_exhausted") ||
    raw.includes("rate limit") ||
    raw.includes("quota") ||
    raw.includes("too many requests") ||
    raw.includes("high demand") ||
    raw.includes("try again later")
  );
}

function describeErrorReason(error) {
  const status = getErrorStatus(error);
  if (status === 429) return "rate limit (429)";
  if (status === 503) return "service unavailable (503)";
  if (status === 404) return "model not found (404)";
  if (isAuthOrConfigError(error)) return `auth error (${status || 401})`;
  if (isSafetyError(error)) return "safety filter";
  if (isRetryableTransientError(error)) return "busy or overloaded";
  return status ? `error (${status})` : "request error";
}

function mapGeminiError(error) {
  if (error instanceof AiServiceError) return error;

  if (isAuthOrConfigError(error)) {
    return new AiServiceError(
      "The AI service could not verify the server configuration. Please try again later.",
      401,
    );
  }
  if (isSafetyError(error)) {
    return new AiServiceError(
      "The AI could not respond to that request. Try rephrasing your prompt.",
      400,
    );
  }
  return new AiServiceError(BUSY_ERROR_MESSAGE, 503);
}

export function extractJson(raw) {
  const trimmed = String(raw ?? "").trim();
  if (!trimmed) {
    throw new Error("Empty AI response.");
  }

  const candidates = [];
  const exactFence = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (exactFence?.[1]) {
    candidates.push(exactFence[1].trim());
  }
  const inlineFence = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  if (inlineFence?.[1] && inlineFence[1].trim() !== candidates[0]) {
    candidates.push(inlineFence[1].trim());
  }
  candidates.push(trimmed);

  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate);
      if (parsed !== null && typeof parsed === "object") {
        return parsed;
      }
    } catch {
      // Fall through to brace/bracket slicing below
    }

    const firstBrace = candidate.indexOf("{");
    const lastBrace = candidate.lastIndexOf("}");
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      try {
        const parsed = JSON.parse(candidate.slice(firstBrace, lastBrace + 1));
        if (parsed !== null && typeof parsed === "object") {
          return parsed;
        }
      } catch {
        // Try array slicing below
      }
    }

    const firstBracket = candidate.indexOf("[");
    const lastBracket = candidate.lastIndexOf("]");
    if (firstBracket !== -1 && lastBracket > firstBracket) {
      try {
        const parsed = JSON.parse(candidate.slice(firstBracket, lastBracket + 1));
        if (parsed !== null && typeof parsed === "object") {
          return parsed;
        }
      } catch {
        // Continue to next candidate
      }
    }
  }

  throw new Error("Could not parse JSON from AI response.");
}

export async function generateText({
  systemInstruction,
  contents,
  temperature = 0.4,
  maxOutputTokens = 2048,
}) {
  const ai = getClient();
  const models = getModelChain();

  for (let mIdx = 0; mIdx < models.length; mIdx += 1) {
    const model = models[mIdx];
    const isFallback = mIdx > 0;
    const maxTransient = isFallback ? 0 : MAX_TRANSIENT_RETRIES;
    let transientRetries = 0;

    while (true) {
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
          throw new Error("Empty response from model.");
        }
        return text;
      } catch (error) {
        if (isAuthOrConfigError(error) || isSafetyError(error)) {
          console.warn(`[gemini] ${describeErrorReason(error)} on ${model}`);
          throw mapGeminiError(error);
        }

        if (isRetryableTransientError(error) && transientRetries < maxTransient) {
          const delayMs =
            TRANSIENT_RETRY_DELAYS_MS[transientRetries] ??
            TRANSIENT_RETRY_DELAYS_MS[TRANSIENT_RETRY_DELAYS_MS.length - 1];
          transientRetries += 1;
          console.warn(
            `[gemini] ${describeErrorReason(error)} on ${model}, retrying in ${delayMs}ms (${transientRetries}/${maxTransient})`,
          );
          await sleep(delayMs);
          continue;
        }

        const nextLabel = !isFallback && mIdx + 1 < models.length ? `, trying fallback ${models[mIdx + 1]}` : "";
        console.warn(`[gemini] ${describeErrorReason(error)} on ${model}${nextLabel}`);
        break;
      }
    }
  }

  throw new AiServiceError(BUSY_ERROR_MESSAGE, 503);
}

const FORMAT_RETRY_INSTRUCTION =
  "\n\nIMPORTANT: Your previous response was not valid JSON in the required format. Return ONLY valid JSON matching the exact requested structure. Do not include markdown fences, comments, trailing commas, or extra text.";

export async function generateJson({
  systemInstruction,
  prompt,
  temperature = 0.3,
  maxOutputTokens = 8192,
  validate,
}) {
  const ai = getClient();
  const models = getModelChain();

  for (let mIdx = 0; mIdx < models.length; mIdx += 1) {
    const model = models[mIdx];
    const isFallback = mIdx > 0;
    const maxTransient = isFallback ? 0 : MAX_TRANSIENT_RETRIES;
    const maxFormat = isFallback ? 0 : MAX_FORMAT_RETRIES;
    let transientRetries = 0;
    let formatRetries = 0;

    while (true) {
      const effectivePrompt = formatRetries > 0 ? `${prompt}${FORMAT_RETRY_INSTRUCTION}` : prompt;
      const effectiveTemp = formatRetries > 0 ? Math.min(temperature, 0.2) : temperature;

      let response;
      try {
        response = await ai.models.generateContent({
          model,
          contents: effectivePrompt,
          config: {
            systemInstruction,
            temperature: effectiveTemp,
            maxOutputTokens,
            responseMimeType: "application/json",
          },
        });
      } catch (error) {
        if (isAuthOrConfigError(error) || isSafetyError(error)) {
          console.warn(`[gemini] ${describeErrorReason(error)} on ${model}`);
          throw mapGeminiError(error);
        }

        if (isRetryableTransientError(error) && transientRetries < maxTransient) {
          const delayMs =
            TRANSIENT_RETRY_DELAYS_MS[transientRetries] ??
            TRANSIENT_RETRY_DELAYS_MS[TRANSIENT_RETRY_DELAYS_MS.length - 1];
          transientRetries += 1;
          console.warn(
            `[gemini] ${describeErrorReason(error)} on ${model}, retrying in ${delayMs}ms (${transientRetries}/${maxTransient})`,
          );
          await sleep(delayMs);
          continue;
        }

        const nextLabel = !isFallback && mIdx + 1 < models.length ? `, trying fallback ${models[mIdx + 1]}` : "";
        console.warn(`[gemini] ${describeErrorReason(error)} on ${model}${nextLabel}`);
        break;
      }

      const raw = response?.text?.trim();
      let parsed;
      let isValid = false;

      if (raw) {
        try {
          parsed = extractJson(raw);
          isValid = typeof validate === "function" ? Boolean(validate(parsed)) : true;
        } catch {
          isValid = false;
        }
      }

      if (isValid) {
        return parsed;
      }

      if (formatRetries < maxFormat) {
        formatRetries += 1;
        console.warn(
          `[gemini] invalid JSON format on ${model}, retrying (${formatRetries}/${maxFormat})`,
        );
        continue;
      }

      const nextLabel = !isFallback && mIdx + 1 < models.length ? `, trying fallback ${models[mIdx + 1]}` : "";
      console.warn(`[gemini] invalid JSON format exhausted on ${model}${nextLabel}`);
      break;
    }
  }

  throw new AiServiceError(BUSY_ERROR_MESSAGE, 503);
}
