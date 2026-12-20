import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from "react";

import type { StudentKind, Subject, UploadedPaper } from "@/lib/study-data";

export type Profile = {
  name: string;
  dob: string;
  isStudent: boolean;
  kind: StudentKind;
  institution: string;
};

export type ChatMessage = { role: "user" | "ai"; text: string };
export type Chat = { id: string; title: string; subjectId: string | null; messages: ChatMessage[] };

type Theme = "light" | "dark";

type StudyState = {
  profile: Profile;
  saveProfile: (profile: Profile) => void;
  subjects: Subject[];
  currentSubject: Subject | null;
  setCurrentSubjectId: (id: string) => void;
  addSubject: (subject: Subject) => void;
  updateSubject: (id: string, patch: Partial<Subject>) => void;
  deleteSubject: (id: string) => void;
  completed: Record<string, string[]>;
  toggleCompleted: (subjectId: string, topicId: string) => void;
  quizScores: Record<string, number[]>;
  addQuizScore: (subjectId: string, percent: number) => void;
  chats: Chat[];
  setChats: Dispatch<SetStateAction<Chat[]>>;
  papers: UploadedPaper[];
  addPaper: (paper: UploadedPaper) => void;
  removePaper: (paperId: string) => void;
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
};

const THEME_KEY = "ssm-theme";
const STORAGE_KEY = "ssm-study-state-v2";

type PersistedState = {
  profile?: Profile;
  subjects?: Subject[];
  currentId?: string | null;
  completed?: Record<string, string[]>;
  quizScores?: Record<string, number[]>;
  chats?: Chat[];
  papers?: UploadedPaper[];
};

function readPersisted(): PersistedState | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === "object" ? (parsed as PersistedState) : null;
  } catch {
    return null;
  }
}

export function StudyProvider({ children }: { children: ReactNode }) {
  const [hydrated, setHydrated] = useState(false);
  const [profile, setProfile] = useState<Profile>(DEFAULT_PROFILE);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [completed, setCompleted] = useState<Record<string, string[]>>({});
  const [quizScores, setQuizScores] = useState<Record<string, number[]>>({});
  const [chats, setChats] = useState<Chat[]>([]);
  const [papers, setPapers] = useState<UploadedPaper[]>([]);
  const [theme, setTheme] = useState<Theme>("light");

  useEffect(() => {
    if (window.localStorage.getItem(THEME_KEY) === "dark") setTheme("dark");
    const saved = readPersisted();
    if (saved) {
      if (saved.profile) setProfile(saved.profile);
      if (Array.isArray(saved.subjects)) setSubjects(saved.subjects);
      if (typeof saved.currentId === "string" || saved.currentId === null) {
        setCurrentId(saved.currentId);
      }
      if (saved.completed && typeof saved.completed === "object") setCompleted(saved.completed);
      if (saved.quizScores && typeof saved.quizScores === "object") setQuizScores(saved.quizScores);
      if (Array.isArray(saved.chats)) setChats(saved.chats);
      if (Array.isArray(saved.papers)) setPapers(saved.papers);
    }
    setHydrated(true);
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
  }, [theme]);

  useEffect(() => {
    if (!hydrated) return;
    const payload: PersistedState = {
      profile,
      subjects,
      currentId,
      completed,
      quizScores,
      chats,
      papers,
    };
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota errors gracefully
    }
  }, [hydrated, profile, subjects, currentId, completed, quizScores, chats, papers]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next = prev === "dark" ? "light" : "dark";
      window.localStorage.setItem(THEME_KEY, next);
      return next;
    });
  }, []);

  const saveProfile = useCallback((next: Profile) => {
    setProfile(next);
  }, []);

  const addSubject = useCallback((subject: Subject) => {
    setSubjects((prev) => [subject, ...prev]);
    setCurrentId(subject.id);
  }, []);

  const updateSubject = useCallback((id: string, patch: Partial<Subject>) => {
    setSubjects((prev) => prev.map((subject) => (subject.id === id ? { ...subject, ...patch } : subject)));
  }, []);

  const deleteSubject = useCallback((id: string) => {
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
    setQuizScores((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
    setPapers((prev) => prev.filter((paper) => paper.subjectId !== id));
  }, []);

  const toggleCompleted = useCallback((subjectId: string, topicId: string) => {
    setCompleted((prev) => {
      const list = prev[subjectId] ?? [];
      return {
        ...prev,
        [subjectId]: list.includes(topicId)
          ? list.filter((id) => id !== topicId)
          : [...list, topicId],
      };
    });
  }, []);

  const addQuizScore = useCallback((subjectId: string, percent: number) => {
    setQuizScores((prev) => ({ ...prev, [subjectId]: [...(prev[subjectId] ?? []), percent] }));
  }, []);

  const addPaper = useCallback((paper: UploadedPaper) => {
    setPapers((prev) => [paper, ...prev]);
  }, []);

  const removePaper = useCallback((paperId: string) => {
    setPapers((prev) => prev.filter((paper) => paper.id !== paperId));
  }, []);

  const value = useMemo<StudyState>(() => {
    const currentSubject = subjects.find((s) => s.id === currentId) ?? subjects[0] ?? null;
    return {
      profile,
      saveProfile,
      subjects,
      currentSubject,
      setCurrentSubjectId: setCurrentId,
      addSubject,
      updateSubject,
      deleteSubject,
      completed,
      toggleCompleted,
      quizScores,
      addQuizScore,
      chats,
      setChats,
      papers,
      addPaper,
      removePaper,
      theme,
      toggleTheme,
    };
  }, [
    profile,
    saveProfile,
    subjects,
    currentId,
    addSubject,
    updateSubject,
    deleteSubject,
    completed,
    toggleCompleted,
    quizScores,
    addQuizScore,
    chats,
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
