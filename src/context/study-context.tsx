import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { toast } from "sonner";

import {
  answerTopicQuestionApi,
  appendChatMessageApi,
  createChatApi,
  createPaperApi,
  createSubjectApi,
  deleteChatApi,
  deletePaperApi,
  deleteSubjectApi,
  deleteSubjectFileApi,
  errorMessage,
  generateSubjectMaterialApi,
  generateTopicQuestionsApi,
  getBootstrap,
  loginUser,
  logoutUser,
  recordQuizAttemptApi,
  saveProfileApi,
  setUnauthorizedHandler,
  signupUser,
  updateSubjectApi,
  updateSubjectFileMaterialApi,
  uploadSubjectFileApi,
  type AnswerTopicQuestionResponse,
  type AuthUser,
  type ChatProvider,
  type GenerateSubjectMaterialResponse,
  type GenerateTopicQuestionsResponse,
} from "@/lib/api";
import type {
  QuizAttempt,
  QuizTopicResult,
  StudentKind,
  Subject,
  SubjectFile,
  SubjectFileCategory,
  UploadedPaper,
} from "@/lib/study-data";

export type Profile = {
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

export type ChatMessage = { role: "user" | "ai"; text: string; provider?: ChatProvider };
export type Chat = { id: string; title: string; subjectId: string | null; messages: ChatMessage[] };

type Theme = "light" | "dark";

type StudyState = {
  authChecked: boolean;
  authLoading: boolean;
  user: AuthUser | null;
  profileSaved: boolean;
  profileCompleted: boolean;
  login: (email: string, password: string) => Promise<{ profileCompleted: boolean }>;
  signup: (email: string, password: string) => Promise<{ profileCompleted: boolean }>;
  logout: () => Promise<void>;
  refreshData: () => Promise<boolean>;

  profile: Profile;
  saveProfile: (profile: Profile) => Promise<void>;
  subjects: Subject[];
  currentSubject: Subject | null;
  setCurrentSubjectId: (id: string) => void;
  addSubject: (subject: Omit<Subject, "id"> & { id?: string }) => Promise<Subject>;
  updateSubject: (id: string, patch: Partial<Subject>) => Promise<void>;
  deleteSubject: (id: string) => Promise<void>;
  uploadSubjectFile: (
    subjectId: string,
    category: SubjectFileCategory,
    file: File,
  ) => Promise<{ file: SubjectFile; subject: Subject }>;
  deleteSubjectFile: (subjectId: string, fileId: string) => Promise<Subject>;
  generateSubjectMaterial: (subjectId: string) => Promise<GenerateSubjectMaterialResponse>;
  activeFileIdBySubject: Record<string, string | null>;
  setActiveFileId: (subjectId: string, fileId: string | null) => void;
  updateSubjectFileMaterial: (
    subjectId: string,
    fileId: string,
    patch: Partial<Pick<SubjectFile, "quiz" | "flashcards">>,
  ) => Promise<Subject>;
  generateTopicQuestions: (
    subjectId: string,
    topicId: string,
    fileId?: string | null,
  ) => Promise<GenerateTopicQuestionsResponse>;
  answerTopicQuestion: (
    subjectId: string,
    topicId: string,
    payload: { questionId: string; selectedIndex: number; fileId?: string | null },
  ) => Promise<AnswerTopicQuestionResponse>;

  completed: Record<string, string[]>;

  quizAttempts: Record<string, QuizAttempt[]>;
  quizScores: Record<string, number[]>;
  addQuizAttempt: (
    subjectId: string,
    payload: {
      percent: number;
      correct: number;
      total: number;
      topicResults: QuizTopicResult[];
    },
  ) => Promise<void>;

  chats: Chat[];
  createChat: (payload: {
    subjectId: string | null;
    title: string;
    messages?: ChatMessage[];
  }) => Promise<Chat>;
  appendChatMessage: (chatId: string, message: ChatMessage) => Promise<void>;
  deleteChat: (chatId: string) => Promise<void>;

  papers: UploadedPaper[];
  addPaper: (paper: Omit<UploadedPaper, "id"> & { id?: string }) => Promise<void>;
  removePaper: (paperId: string) => Promise<void>;

  theme: Theme;
  toggleTheme: () => void;
};

const StudyContext = createContext<StudyState | null>(null);

const DEFAULT_PROFILE: Profile = {
  name: "Student",
  dob: "",
  isStudent: true,
  kind: "college",
  institution: "",
  degree: "",
  course: "",
  klass: "",
  board: "",
};

const THEME_KEY = "ssm-theme";
const LEGACY_STORAGE_KEY = "ssm-study-state-v2";

export function StudyProvider({ children }: { children: ReactNode }) {
  const [authChecked, setAuthChecked] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [profileSaved, setProfileSaved] = useState(false);
  const [profileCompleted, setProfileCompleted] = useState(false);

  const [profile, setProfile] = useState<Profile>(DEFAULT_PROFILE);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [activeFileIdBySubject, setActiveFileIdBySubject] = useState<Record<string, string | null>>(
    {},
  );
  const [completed, setCompleted] = useState<Record<string, string[]>>({});
  const [quizAttempts, setQuizAttempts] = useState<Record<string, QuizAttempt[]>>({});
  const [quizScores, setQuizScores] = useState<Record<string, number[]>>({});
  const [chats, setChats] = useState<Chat[]>([]);
  const [papers, setPapers] = useState<UploadedPaper[]>([]);
  const [theme, setTheme] = useState<Theme>("light");

  const clearUserState = useCallback(() => {
    setUser(null);
    setProfileSaved(false);
    setProfileCompleted(false);
    setProfile(DEFAULT_PROFILE);
    setSubjects([]);
    setCurrentId(null);
    setActiveFileIdBySubject({});
    setCompleted({});
    setQuizAttempts({});
    setQuizScores({});
    setChats([]);
    setPapers([]);
  }, []);

  const applyBootstrap = useCallback((data: Awaited<ReturnType<typeof getBootstrap>>) => {
    setUser(data.user);
    setProfile({ ...DEFAULT_PROFILE, ...(data.profile ?? {}) });
    setProfileSaved(Boolean(data.profileSaved ?? data.profileCompleted));
    setProfileCompleted(Boolean(data.profileCompleted));
    setSubjects(Array.isArray(data.subjects) ? data.subjects : []);
    setCurrentId((prev) => {
      if (prev && data.subjects.some((s) => s.id === prev)) return prev;
      return data.subjects[0]?.id ?? null;
    });
    setCompleted(data.completed ?? {});
    setQuizAttempts(data.quizAttempts ?? {});
    setQuizScores(data.quizScores ?? {});
    setChats(Array.isArray(data.chats) ? data.chats : []);
    setPapers(Array.isArray(data.papers) ? data.papers : []);
  }, []);

  const refreshData = useCallback(async () => {
    try {
      const data = await getBootstrap();
      applyBootstrap(data);
      return data.profileCompleted;
    } catch {
      clearUserState();
      return false;
    }
  }, [applyBootstrap, clearUserState]);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      clearUserState();
    });
    return () => {
      setUnauthorizedHandler(null);
    };
  }, [clearUserState]);

  useEffect(() => {
    try {
      if (window.localStorage.getItem(THEME_KEY) === "dark") setTheme("dark");
      // Remove legacy local-only study data so accounts never see stale data
      window.localStorage.removeItem(LEGACY_STORAGE_KEY);
    } catch {
      // Ignore storage access errors
    }

    let active = true;
    getBootstrap()
      .then((data) => {
        if (!active) return;
        applyBootstrap(data);
      })
      .catch(() => {
        if (!active) return;
        clearUserState();
      })
      .finally(() => {
        if (active) setAuthChecked(true);
      });

    return () => {
      active = false;
    };
  }, [applyBootstrap, clearUserState]);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next = prev === "dark" ? "light" : "dark";
      try {
        window.localStorage.setItem(THEME_KEY, next);
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }, []);

  const login = useCallback(
    async (email: string, password: string) => {
      setAuthLoading(true);
      try {
        const res = await loginUser(email, password);
        const data = await getBootstrap();
        applyBootstrap(data);
        setAuthChecked(true);
        return { profileCompleted: res.profileCompleted || data.profileCompleted };
      } finally {
        setAuthLoading(false);
      }
    },
    [applyBootstrap],
  );

  const signup = useCallback(
    async (email: string, password: string) => {
      setAuthLoading(true);
      try {
        const res = await signupUser(email, password);
        const data = await getBootstrap();
        applyBootstrap(data);
        setAuthChecked(true);
        return { profileCompleted: res.profileCompleted || data.profileCompleted };
      } finally {
        setAuthLoading(false);
      }
    },
    [applyBootstrap],
  );

  const logout = useCallback(async () => {
    try {
      await logoutUser();
    } catch {
      // Still clear client state even if network failed
    } finally {
      clearUserState();
      setAuthChecked(true);
    }
  }, [clearUserState]);

  const saveProfile = useCallback(async (next: Profile) => {
    const res = await saveProfileApi(next);
    setProfile({ ...DEFAULT_PROFILE, ...res.profile });
    setProfileSaved(true);
    setProfileCompleted(res.profileCompleted);
  }, []);

  const addSubject = useCallback(async (subject: Omit<Subject, "id"> & { id?: string }) => {
    const res = await createSubjectApi(subject);
    setSubjects((prev) => [res.subject, ...prev]);
    setCurrentId(res.subject.id);
    return res.subject;
  }, []);

  const updateSubject = useCallback(async (id: string, patch: Partial<Subject>) => {
    const serverPatch = {
      ...(patch.name !== undefined ? { name: patch.name } : {}),
      ...(patch.examInDays !== undefined ? { examInDays: patch.examInDays } : {}),
      ...(patch.fileName !== undefined ? { fileName: patch.fileName } : {}),
      ...(patch.syllabusText !== undefined ? { syllabusText: patch.syllabusText } : {}),
      ...(patch.topics !== undefined ? { topics: patch.topics } : {}),
      ...(patch.studyGuide !== undefined ? { studyGuide: patch.studyGuide } : {}),
      ...(patch.expectedQuestions !== undefined
        ? { expectedQuestions: patch.expectedQuestions }
        : {}),
      ...(patch.quiz !== undefined ? { quiz: patch.quiz } : {}),
      ...(patch.flashcards !== undefined ? { flashcards: patch.flashcards } : {}),
    };
    const res = await updateSubjectApi(id, serverPatch);
    setSubjects((prev) => prev.map((subject) => (subject.id === id ? res.subject : subject)));
  }, []);

  const deleteSubject = useCallback(async (id: string) => {
    await deleteSubjectApi(id);
    setSubjects((prev) => {
      const next = prev.filter((subject) => subject.id !== id);
      setCurrentId((curr) => (curr === id ? (next[0]?.id ?? null) : curr));
      return next;
    });
    setCompleted((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
    setQuizAttempts((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
    setQuizScores((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
    setChats((prev) => prev.filter((chat) => chat.subjectId !== id));
    setPapers((prev) => prev.filter((paper) => paper.subjectId !== id));
  }, []);

  const uploadSubjectFile = useCallback(
    async (subjectId: string, category: SubjectFileCategory, file: File) => {
      const res = await uploadSubjectFileApi(subjectId, category, file);
      setSubjects((prev) =>
        prev.map((subject) => (subject.id === subjectId ? res.subject : subject)),
      );
      return res;
    },
    [],
  );

  const deleteSubjectFile = useCallback(async (subjectId: string, fileId: string) => {
    const res = await deleteSubjectFileApi(subjectId, fileId);
    setSubjects((prev) =>
      prev.map((subject) => (subject.id === subjectId ? res.subject : subject)),
    );
    setActiveFileIdBySubject((prev) =>
      prev[subjectId] === fileId ? { ...prev, [subjectId]: null } : prev,
    );
    return res.subject;
  }, []);

  const setActiveFileId = useCallback((subjectId: string, fileId: string | null) => {
    setActiveFileIdBySubject((prev) => ({
      ...prev,
      [subjectId]: fileId,
    }));
  }, []);

  const updateSubjectFileMaterial = useCallback(
    async (
      subjectId: string,
      fileId: string,
      patch: Partial<Pick<SubjectFile, "quiz" | "flashcards">>,
    ) => {
      const res = await updateSubjectFileMaterialApi(subjectId, fileId, patch);
      setSubjects((prev) =>
        prev.map((subject) => (subject.id === subjectId ? res.subject : subject)),
      );
      return res.subject;
    },
    [],
  );

  const generateSubjectMaterial = useCallback(async (subjectId: string) => {
    const res = await generateSubjectMaterialApi(subjectId);
    setSubjects((prev) =>
      prev.map((subject) => (subject.id === subjectId ? res.subject : subject)),
    );
    setCurrentId(subjectId);
    return res;
  }, []);

  const generateTopicQuestions = useCallback(
    async (subjectId: string, topicId: string, fileId?: string | null) => {
      const res = await generateTopicQuestionsApi(subjectId, topicId, fileId);
      setSubjects((prev) =>
        prev.map((subject) => (subject.id === subjectId ? res.subject : subject)),
      );
      return res;
    },
    [],
  );

  const answerTopicQuestion = useCallback(
    async (
      subjectId: string,
      topicId: string,
      payload: { questionId: string; selectedIndex: number; fileId?: string | null },
    ) => {
      const res = await answerTopicQuestionApi(subjectId, topicId, payload);
      setCompleted((prev) => ({
        ...prev,
        [subjectId]: res.completedTopicIds,
      }));
      return res;
    },
    [],
  );

  const addQuizAttempt = useCallback(
    async (
      subjectId: string,
      payload: {
        percent: number;
        correct: number;
        total: number;
        topicResults: QuizTopicResult[];
      },
    ) => {
      const res = await recordQuizAttemptApi(subjectId, payload);
      setQuizAttempts((prev) => ({
        ...prev,
        [subjectId]: [...(prev[subjectId] ?? []), res.attempt],
      }));
      setQuizScores((prev) => ({
        ...prev,
        [subjectId]: [...(prev[subjectId] ?? []), res.attempt.percent],
      }));
    },
    [],
  );

  const createChat = useCallback(
    async (payload: { subjectId: string | null; title: string; messages?: ChatMessage[] }) => {
      const res = await createChatApi(payload);
      setChats((prev) => [res.chat, ...prev]);
      return res.chat;
    },
    [],
  );

  const appendChatMessage = useCallback(async (chatId: string, message: ChatMessage) => {
    setChats((prev) =>
      prev.map((chat) =>
        chat.id === chatId ? { ...chat, messages: [...chat.messages, message] } : chat,
      ),
    );
    try {
      const res = await appendChatMessageApi(chatId, message);
      setChats((prev) => prev.map((chat) => (chat.id === chatId ? res.chat : chat)));
    } catch (err) {
      toast.error(errorMessage(err, "Could not save chat message."));
    }
  }, []);

  const deleteChat = useCallback(async (chatId: string) => {
    await deleteChatApi(chatId);
    setChats((prev) => prev.filter((chat) => chat.id !== chatId));
  }, []);

  const addPaper = useCallback(async (paper: Omit<UploadedPaper, "id"> & { id?: string }) => {
    const res = await createPaperApi(paper);
    setPapers((prev) => [res.paper, ...prev]);
  }, []);

  const removePaper = useCallback(async (paperId: string) => {
    await deletePaperApi(paperId);
    setPapers((prev) => prev.filter((paper) => paper.id !== paperId));
  }, []);

  const value = useMemo<StudyState>(() => {
    const currentSubject = subjects.find((s) => s.id === currentId) ?? subjects[0] ?? null;
    return {
      authChecked,
      authLoading,
      user,
      profileSaved,
      profileCompleted,
      login,
      signup,
      logout,
      refreshData,
      profile,
      saveProfile,
      subjects,
      currentSubject,
      setCurrentSubjectId: setCurrentId,
      addSubject,
      updateSubject,
      deleteSubject,
      uploadSubjectFile,
      deleteSubjectFile,
      generateSubjectMaterial,
      activeFileIdBySubject,
      setActiveFileId,
      updateSubjectFileMaterial,
      generateTopicQuestions,
      answerTopicQuestion,
      completed,
      quizAttempts,
      quizScores,
      addQuizAttempt,
      chats,
      createChat,
      appendChatMessage,
      deleteChat,
      papers,
      addPaper,
      removePaper,
      theme,
      toggleTheme,
    };
  }, [
    authChecked,
    authLoading,
    user,
    profileSaved,
    profileCompleted,
    login,
    signup,
    logout,
    refreshData,
    profile,
    saveProfile,
    subjects,
    currentId,
    addSubject,
    updateSubject,
    deleteSubject,
    uploadSubjectFile,
    deleteSubjectFile,
    generateSubjectMaterial,
    activeFileIdBySubject,
    setActiveFileId,
    updateSubjectFileMaterial,
    generateTopicQuestions,
    answerTopicQuestion,
    completed,
    quizAttempts,
    quizScores,
    addQuizAttempt,
    chats,
    createChat,
    appendChatMessage,
    deleteChat,
    papers,
    addPaper,
    removePaper,
    theme,
    toggleTheme,
  ]);

  return <StudyContext.Provider value={value}>{children}</StudyContext.Provider>;
}

export function useStudy(): StudyState {
  const ctx = useContext(StudyContext);
  if (!ctx) throw new Error("useStudy must be used inside StudyProvider");
  return ctx;
}
