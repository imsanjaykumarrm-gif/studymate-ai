import type {
  ExpectedQuestion,
  FlashcardItem,
  Priority,
  QuizAttempt,
  QuizQuestion,
  QuizTopicResult,
  StudentKind,
  StudyGuideItem,
  Subject,
  SubjectFile,
  SubjectFileCategory,
  Topic,
  TopicCheckQuestion,
  UploadedPaper,
} from "./study-data";

export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

let unauthorizedHandler: (() => void) | null = null;

export function setUnauthorizedHandler(handler: (() => void) | null) {
  unauthorizedHandler = handler;
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, {
      ...init,
      credentials: "include",
    });
  } catch {
    throw new ApiError(
      "Could not reach the server. Please make sure it is running and try again.",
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
    await response.text().catch(() => "");
    if (!response.ok) {
      const isAiBusy =
        response.status === 429 ||
        response.status === 502 ||
        response.status === 503 ||
        response.status === 504;
      throw new ApiError(
        isAiBusy
          ? "The AI is busy right now. Please try again in a minute."
          : "Something went wrong. Please try again.",
        response.status,
      );
    }
  }

  if (!response.ok) {
    if (
      response.status === 401 &&
      !url.startsWith("/api/auth/login") &&
      !url.startsWith("/api/auth/signup") &&
      !url.startsWith("/api/auth/me") &&
      unauthorizedHandler
    ) {
      unauthorizedHandler();
    }

    const fallbackMsg =
      response.status === 429 ||
      response.status === 502 ||
      response.status === 503 ||
      response.status === 504
        ? "The AI is busy right now. Please try again in a minute."
        : "Something went wrong. Please try again.";
    const message =
      data &&
      typeof data === "object" &&
      "error" in data &&
      typeof (data as { error: unknown }).error === "string"
        ? (data as { error: string }).error
        : fallbackMsg;
    throw new ApiError(message, response.status);
  }

  return data as T;
}

export type AuthUser = {
  id: string;
  email: string;
};

export type UserProfile = {
  name: string;
  dob: string;
  isStudent: boolean;
  kind: StudentKind;
  institution: string;
  degree: string;
  course: string;
  klass: string;
  board: string;
};

export type ChatProvider = "gemini" | "groq" | "ollama";

export type ApiChatMessage = { role: "user" | "ai"; text: string; provider?: ChatProvider };
export type ApiChat = {
  id: string;
  title: string;
  subjectId: string | null;
  messages: ApiChatMessage[];
  createdAt?: string;
  updatedAt?: string;
};

export type AuthResponse = {
  user: AuthUser;
  profileCompleted: boolean;
};

export type MeResponse = {
  user: AuthUser;
  profileCompleted: boolean;
  aiConfigured: boolean;
  model: string;
};

export type BootstrapResponse = {
  user: AuthUser;
  profile: UserProfile;
  profileSaved?: boolean;
  profileCompleted: boolean;
  subjects: Subject[];
  completed: Record<string, string[]>;
  quizAttempts: Record<string, QuizAttempt[]>;
  quizScores: Record<string, number[]>;
  chats: ApiChat[];
  papers: UploadedPaper[];
};

export type HealthResponse = {
  ok: boolean;
  aiConfigured?: boolean;
  model?: string;
};

export type ChatProvidersResponse = {
  providers: ChatProvider[];
  geminiConfigured: boolean;
  groqConfigured: boolean;
  ollamaAvailable: boolean;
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
  provider?: ChatProvider;
  message: string;
  history: ApiChatMessage[];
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
  provider?: ChatProvider;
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

// ---------- Auth ----------

export function signupUser(email: string, password: string): Promise<AuthResponse> {
  return requestJson<AuthResponse>("/api/auth/signup", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
}

export function loginUser(email: string, password: string): Promise<AuthResponse> {
  return requestJson<AuthResponse>("/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
}

export function logoutUser(): Promise<{ ok: boolean }> {
  return requestJson<{ ok: boolean }>("/api/auth/logout", {
    method: "POST",
  });
}

export function getMe(): Promise<MeResponse> {
  return requestJson<MeResponse>("/api/auth/me");
}

export function getBootstrap(): Promise<BootstrapResponse> {
  return requestJson<BootstrapResponse>("/api/bootstrap");
}

// ---------- Profile ----------

export function saveProfileApi(
  profile: UserProfile,
): Promise<{ profile: UserProfile; profileSaved?: boolean; profileCompleted: boolean }> {
  return requestJson<{ profile: UserProfile; profileSaved?: boolean; profileCompleted: boolean }>(
    "/api/profile",
    {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(profile),
    },
  );
}

// ---------- Subjects & Study Progress ----------

export function createSubjectApi(
  payload: Omit<Subject, "id"> & { id?: string },
): Promise<{ subject: Subject }> {
  return requestJson<{ subject: Subject }>("/api/subjects", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export function updateSubjectApi(
  id: string,
  patch: Partial<
    Pick<
      Subject,
      | "name"
      | "examInDays"
      | "fileName"
      | "syllabusText"
      | "topics"
      | "studyGuide"
      | "expectedQuestions"
      | "quiz"
      | "flashcards"
    >
  >,
): Promise<{ subject: Subject }> {
  return requestJson<{ subject: Subject }>(`/api/subjects/${encodeURIComponent(id)}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(patch),
  });
}

export function deleteSubjectApi(id: string): Promise<{ ok: boolean; id: string }> {
  return requestJson<{ ok: boolean; id: string }>(`/api/subjects/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

export function uploadSubjectFileApi(
  subjectId: string,
  category: SubjectFileCategory,
  file: File,
): Promise<{ file: SubjectFile; subject: Subject }> {
  const formData = new FormData();
  formData.append("category", category);
  formData.append("file", file);
  return requestJson<{ file: SubjectFile; subject: Subject }>(
    `/api/subjects/${encodeURIComponent(subjectId)}/files`,
    {
      method: "POST",
      body: formData,
    },
  );
}

export function deleteSubjectFileApi(
  subjectId: string,
  fileId: string,
): Promise<{ ok: boolean; id: string; subject: Subject }> {
  return requestJson<{ ok: boolean; id: string; subject: Subject }>(
    `/api/subjects/${encodeURIComponent(subjectId)}/files/${encodeURIComponent(fileId)}`,
    {
      method: "DELETE",
    },
  );
}

export type GenerateSubjectMaterialResponse = {
  alreadyGenerated?: boolean;
  message?: string;
  generatedCount?: number;
  generatedFileIds?: string[];
  subject: Subject;
};

export type GenerateTopicQuestionsResponse = {
  topicId: string;
  checkQuestions: TopicCheckQuestion[];
  cached: boolean;
  subject: Subject;
};

export type AnswerTopicQuestionResponse = {
  correct: boolean;
  newlyCompleted: boolean;
  alreadyCompleted: boolean;
  correctIndex: number;
  explanation: string;
  subjectId: string;
  topicId: string;
  completedTopicIds: string[];
};

export function generateSubjectMaterialApi(
  subjectId: string,
): Promise<GenerateSubjectMaterialResponse> {
  return requestJson<GenerateSubjectMaterialResponse>(
    `/api/subjects/${encodeURIComponent(subjectId)}/generate`,
    {
      method: "POST",
    },
  );
}

export function getSubjectFileMaterialApi(
  subjectId: string,
  fileId: string,
): Promise<{ file: SubjectFile }> {
  return requestJson<{ file: SubjectFile }>(
    `/api/subjects/${encodeURIComponent(subjectId)}/files/${encodeURIComponent(fileId)}/material`,
  );
}

export function updateSubjectFileMaterialApi(
  subjectId: string,
  fileId: string,
  patch: Partial<Pick<SubjectFile, "quiz" | "flashcards">>,
): Promise<{ file: SubjectFile; subject: Subject }> {
  return requestJson<{ file: SubjectFile; subject: Subject }>(
    `/api/subjects/${encodeURIComponent(subjectId)}/files/${encodeURIComponent(fileId)}`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    },
  );
}

export function generateTopicQuestionsApi(
  subjectId: string,
  topicId: string,
  fileId?: string | null,
): Promise<GenerateTopicQuestionsResponse> {
  return requestJson<GenerateTopicQuestionsResponse>(
    `/api/subjects/${encodeURIComponent(subjectId)}/topics/${encodeURIComponent(topicId)}/questions`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(fileId ? { fileId } : {}),
    },
  );
}

export function answerTopicQuestionApi(
  subjectId: string,
  topicId: string,
  payload: { questionId: string; selectedIndex: number; fileId?: string | null },
): Promise<AnswerTopicQuestionResponse> {
  return requestJson<AnswerTopicQuestionResponse>(
    `/api/subjects/${encodeURIComponent(subjectId)}/topics/${encodeURIComponent(topicId)}/answer`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        questionId: payload.questionId,
        selectedIndex: payload.selectedIndex,
        ...(payload.fileId ? { fileId: payload.fileId } : {}),
      }),
    },
  );
}

export function toggleCompletedApi(
  subjectId: string,
  topicId: string,
  completed?: boolean,
): Promise<{ subjectId: string; completedTopicIds: string[] }> {
  return requestJson<{ subjectId: string; completedTopicIds: string[] }>(
    `/api/subjects/${encodeURIComponent(subjectId)}/completed`,
    {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ topicId, ...(completed !== undefined ? { completed } : {}) }),
    },
  );
}

export function recordQuizAttemptApi(
  subjectId: string,
  payload: {
    percent: number;
    correct: number;
    total: number;
    topicResults: QuizTopicResult[];
  },
): Promise<{ attempt: QuizAttempt }> {
  return requestJson<{ attempt: QuizAttempt }>(
    `/api/subjects/${encodeURIComponent(subjectId)}/quiz-attempts`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    },
  );
}

// ---------- Chats ----------

export function createChatApi(payload: {
  id?: string;
  subjectId: string | null;
  title: string;
  messages?: ApiChatMessage[];
}): Promise<{ chat: ApiChat }> {
  return requestJson<{ chat: ApiChat }>("/api/chats", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export function appendChatMessageApi(
  chatId: string,
  message: ApiChatMessage,
): Promise<{ chat: ApiChat }> {
  return requestJson<{ chat: ApiChat }>(`/api/chats/${encodeURIComponent(chatId)}/messages`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(message),
  });
}

export function deleteChatApi(chatId: string): Promise<{ ok: boolean; id: string }> {
  return requestJson<{ ok: boolean; id: string }>(`/api/chats/${encodeURIComponent(chatId)}`, {
    method: "DELETE",
  });
}

// ---------- Papers ----------

export function createPaperApi(paper: Omit<UploadedPaper, "id"> & { id?: string }): Promise<{
  paper: UploadedPaper;
}> {
  return requestJson<{ paper: UploadedPaper }>("/api/papers", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(paper),
  });
}

export function deletePaperApi(paperId: string): Promise<{ ok: boolean; id: string }> {
  return requestJson<{ ok: boolean; id: string }>(`/api/papers/${encodeURIComponent(paperId)}`, {
    method: "DELETE",
  });
}

// ---------- AI & Upload ----------

export function checkHealth(): Promise<HealthResponse> {
  return requestJson<HealthResponse>("/api/health");
}

export function getChatProviders(): Promise<ChatProvidersResponse> {
  return requestJson<ChatProvidersResponse>("/api/chat/providers");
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

export function errorMessage(
  error: unknown,
  fallback = "Something went wrong. Please try again.",
): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error && error.message.trim()) return error.message;
  return fallback;
}
