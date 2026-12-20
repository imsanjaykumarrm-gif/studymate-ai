import type {
  ExpectedQuestion,
  FlashcardItem,
  Priority,
  QuizQuestion,
  StudentKind,
  StudyGuideItem,
  Topic,
} from "./study-data";

export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, init);
  } catch {
    throw new ApiError(
      "Could not reach the backend server. Make sure it is running on port 3001 (npm run dev).",
      0,
    );
  }

  let data: unknown = null;
  const contentType = response.headers.get("content-type") ?? "";
  if (contentType.includes("application/json")) {
    try {
      data = await response.json();
    } catch {
      data = null;
    }
  } else {
    const text = await response.text().catch(() => "");
    if (!response.ok) {
      throw new ApiError(
        text.trim() || `Request failed (${response.status}). Please try again.`,
        response.status,
      );
    }
  }

  if (!response.ok) {
    const message =
      data &&
      typeof data === "object" &&
      "error" in data &&
      typeof (data as { error: unknown }).error === "string"
        ? (data as { error: string }).error
        : `Request failed (${response.status}). Please try again.`;
    throw new ApiError(message, response.status);
  }

  return data as T;
}

export type HealthResponse = {
  ok: boolean;
  aiConfigured: boolean;
  model: string;
};

export type UploadResponse = {
  id: string;
  fileName: string;
  text: string;
  charCount: number;
  pageCount: number;
  size: number;
};

export type AnalyzePayload = {
  syllabusText: string;
  subject: string;
  kind: StudentKind;
  course: string;
  degree: string;
  klass: string;
  board: string;
};

export type AnalyzeResponse = {
  topics: Topic[];
  studyGuide: StudyGuideItem[];
  expectedQuestions: ExpectedQuestion[];
};

export type ChatPayload = {
  message: string;
  history: { role: "user" | "ai"; text: string }[];
  syllabusText: string;
  subject: string;
  kind: StudentKind;
  course: string;
  degree: string;
  klass: string;
  board: string;
  topics: {
    title: string;
    priority: Priority;
    reason?: string;
    summary?: string;
    points?: string[];
  }[];
};

export type ChatResponse = {
  reply: string;
};

export type QuizPayload = {
  syllabusText: string;
  subject: string;
  topics: {
    id?: string;
    title: string;
    priority: Priority;
    reason?: string;
    summary?: string;
    points?: string[];
  }[];
  count?: number;
};

export type QuizResponse = {
  questions: QuizQuestion[];
};

export type FlashcardsPayload = {
  syllabusText: string;
  subject: string;
  topics: {
    id?: string;
    title: string;
    priority: Priority;
    reason?: string;
    summary?: string;
    points?: string[];
  }[];
  count?: number;
};

export type FlashcardsResponse = {
  flashcards: FlashcardItem[];
};

export function checkHealth(): Promise<HealthResponse> {
  return requestJson<HealthResponse>("/api/health");
}

export async function uploadPdf(file: File): Promise<UploadResponse> {
  const formData = new FormData();
  formData.append("file", file);
  return requestJson<UploadResponse>("/api/upload", {
    method: "POST",
    body: formData,
  });
}

export function analyzeSyllabus(payload: AnalyzePayload): Promise<AnalyzeResponse> {
  return requestJson<AnalyzeResponse>("/api/analyze", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export function sendChatMessage(payload: ChatPayload): Promise<ChatResponse> {
  return requestJson<ChatResponse>("/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export function generateQuiz(payload: QuizPayload): Promise<QuizResponse> {
  return requestJson<QuizResponse>("/api/quiz", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export function generateFlashcards(payload: FlashcardsPayload): Promise<FlashcardsResponse> {
  return requestJson<FlashcardsResponse>("/api/flashcards", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export function errorMessage(error: unknown, fallback = "Something went wrong. Please try again."): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error && error.message.trim()) return error.message;
  return fallback;
}
