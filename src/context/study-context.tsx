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

import { answerFor, QUICK_PROMPTS } from "@/lib/ai";
import { getTopics, sampleSubjects, type StudentKind, type Subject } from "@/lib/study-data";

export type Profile = {
  name: string;
  dob: string;
  isStudent: boolean;
  kind: StudentKind;
  institution: string;
};

export type ChatMessage = { role: "user" | "ai"; text: string };
export type Chat = { id: string; title: string; messages: ChatMessage[] };

type Theme = "light" | "dark";

type StudyState = {
  profile: Profile;
  saveProfile: (profile: Profile) => void;
  subjects: Subject[];
  currentSubject: Subject;
  setCurrentSubjectId: (id: string) => void;
  addSubject: (subject: Subject) => void;
  completed: Record<string, string[]>;
  toggleCompleted: (subjectId: string, topicId: string) => void;
  quizScores: Record<string, number[]>;
  addQuizScore: (subjectId: string, percent: number) => void;
  chats: Chat[];
  setChats: Dispatch<SetStateAction<Chat[]>>;
  theme: Theme;
  toggleTheme: () => void;
};

const StudyContext = createContext<StudyState | null>(null);

const DEFAULT_PROFILE: Profile = {
  name: "Aarav Sharma",
  dob: "2005-08-14",
  isStudent: true,
  kind: "college",
  institution: "City Engineering College",
};

function seedChats(subject: Subject): Chat[] {
  const topics = getTopics(subject);
  return QUICK_PROMPTS.map((prompt, i) => ({
    id: `sample-${subject.id}-${i}`,
    title: prompt,
    messages: [
      { role: "user", text: prompt },
      { role: "ai", text: answerFor(prompt, subject, topics) },
    ],
  }));
}

function seedCompleted(subjects: Subject[]): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  subjects.forEach((subject, i) => {
    out[subject.id] = getTopics(subject)
      .slice(0, i === 0 ? 2 : 1)
      .map((topic) => topic.id);
  });
  return out;
}

function seedScores(subjects: Subject[]): Record<string, number[]> {
  const out: Record<string, number[]> = {};
  subjects.forEach((subject, i) => {
    out[subject.id] = i === 0 ? [50, 67, 67, 83] : [40, 60];
  });
  return out;
}

const THEME_KEY = "ssm-theme";

export function StudyProvider({ children }: { children: ReactNode }) {
  const [profile, setProfile] = useState(DEFAULT_PROFILE);
  const [subjects, setSubjects] = useState(() => sampleSubjects("college"));
  const [currentId, setCurrentId] = useState("dsa");
  const [completed, setCompleted] = useState(() => seedCompleted(sampleSubjects("college")));
  const [quizScores, setQuizScores] = useState(() => seedScores(sampleSubjects("college")));
  const [chats, setChats] = useState<Chat[]>(() => {
    const first = sampleSubjects("college")[0];
    return first ? seedChats(first) : [];
  });
  const [theme, setTheme] = useState<Theme>("light");

  useEffect(() => {
    if (window.localStorage.getItem(THEME_KEY) === "dark") setTheme("dark");
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next = prev === "dark" ? "light" : "dark";
      window.localStorage.setItem(THEME_KEY, next);
      return next;
    });
  }, []);

  const saveProfile = useCallback((next: Profile) => {
    setProfile(next);
    const fresh = sampleSubjects(next.kind);
    const first = fresh[0];
    setSubjects(fresh);
    setCompleted(seedCompleted(fresh));
    setQuizScores(seedScores(fresh));
    if (first) {
      setCurrentId(first.id);
      setChats(seedChats(first));
    }
  }, []);

  const addSubject = useCallback((subject: Subject) => {
    setSubjects((prev) => [subject, ...prev]);
    setCurrentId(subject.id);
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

  const value = useMemo<StudyState | null>(() => {
    const currentSubject = subjects.find((s) => s.id === currentId) ?? subjects[0];
    if (!currentSubject) return null;
    return {
      profile,
      saveProfile,
      subjects,
      currentSubject,
      setCurrentSubjectId: setCurrentId,
      addSubject,
      completed,
      toggleCompleted,
      quizScores,
      addQuizScore,
      chats,
      setChats,
      theme,
      toggleTheme,
    };
  }, [
    profile, saveProfile, subjects, currentId, addSubject, completed, toggleCompleted,
    quizScores, addQuizScore, chats, theme, toggleTheme,
  ]);

  return <StudyContext.Provider value={value}>{children}</StudyContext.Provider>;
}

export function useStudy(): StudyState {
  const ctx = useContext(StudyContext);
  if (!ctx) throw new Error("useStudy must be used inside StudyProvider");
  return ctx;
}
