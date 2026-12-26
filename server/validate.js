import { z } from "zod";

export const PRIORITY_VALUES = ["High", "Medium", "Low"];

export const DEGREES = ["BE", "BTech", "BSc", "BCom", "BCA", "MCA", "MBA", "Diploma"];

export const COURSES_BY_DEGREE = {
  BE: ["CSE", "ECE", "EEE", "Mechanical", "Civil", "IT", "AI and Data Science"],
  BTech: [
    "CSE",
    "ECE",
    "EEE",
    "Mechanical",
    "Civil",
    "IT",
    "AI and Data Science",
    "Data Science",
    "Cyber Security",
  ],
  BSc: [
    "Computer Science",
    "Mathematics",
    "Physics",
    "Chemistry",
    "Biology",
    "Data Science",
    "Information Technology",
  ],
  BCom: [
    "General",
    "Accounting and Finance",
    "Computer Applications",
    "Banking and Insurance",
    "Corporate Secretaryship",
  ],
  BCA: [
    "Computer Applications",
    "Data Science",
    "Cloud Computing",
    "Cyber Security",
    "AI and Machine Learning",
  ],
  MCA: [
    "Computer Applications",
    "Data Science",
    "Cloud Computing",
    "AI and Machine Learning",
    "Cyber Security",
  ],
  MBA: [
    "Finance",
    "Marketing",
    "Human Resources",
    "Operations",
    "Business Analytics",
    "Information Technology",
  ],
  Diploma: [
    "Computer Engineering",
    "Electronics and Communication",
    "Electrical and Electronics",
    "Mechanical Engineering",
    "Civil Engineering",
    "Information Technology",
  ],
};

export const CLASSES = ["Class 8", "Class 9", "Class 10", "Class 11", "Class 12"];
export const BOARDS = ["CBSE", "ICSE", "State Board"];

export const FILE_CATEGORIES = ["syllabus", "notes", "textbook"];

const cleanText = (max) =>
  z
    .string()
    .transform((v) => v.trim())
    .refine((v) => v.length <= max, `Text must be at most ${max.toLocaleString()} characters.`);

export const safeId = z
  .string()
  .trim()
  .min(1, "Invalid ID.")
  .max(120, "ID is too long.")
  .regex(/^[A-Za-z0-9_-]+$/, "Invalid ID format.");

export const safeTopicId = z
  .string()
  .trim()
  .min(1, "Topic ID is required.")
  .max(120, "Topic ID is too long.")
  .regex(/^[A-Za-z0-9_.:-]+$/, "Invalid topic ID format.");

const emailField = z
  .string({ error: "Please enter your email address." })
  .trim()
  .toLowerCase()
  .min(1, "Please enter your email address.")
  .max(254, "Email address is too long.")
  .email("Please enter a valid email address.");

export const signupSchema = z.object({
  email: emailField,
  password: z
    .string({ error: "Please enter a password." })
    .min(8, "Password must be at least 8 characters and include a letter and a number.")
    .max(128, "Password must be at most 128 characters.")
    .refine((val) => /[A-Za-z]/.test(val), {
      message: "Password must be at least 8 characters and include a letter and a number.",
    })
    .refine((val) => /\d/.test(val), {
      message: "Password must be at least 8 characters and include a letter and a number.",
    }),
});

export const loginSchema = z.object({
  email: emailField,
  password: z
    .string({ error: "Please enter your password." })
    .min(1, "Please enter your password.")
    .max(128, "Password is too long."),
});

export const profileSchema = z
  .object({
    name: z
      .string({ error: "Please enter your name." })
      .trim()
      .min(1, "Please enter your name.")
      .max(120, "Name must be at most 120 characters."),
    dob: z
      .string()
      .trim()
      .refine((val) => val === "" || /^\d{4}-\d{2}-\d{2}$/.test(val), {
        message: "Date of birth must be a valid date (YYYY-MM-DD).",
      })
      .optional()
      .default(""),
    isStudent: z.boolean({ error: "Please tell us whether you are a student." }),
    kind: z.enum(["school", "college"]).optional().default("college"),
    institution: cleanText(160).optional().default(""),
    degree: cleanText(100).optional().default(""),
    course: cleanText(100).optional().default(""),
    klass: cleanText(100).optional().default(""),
    board: cleanText(100).optional().default(""),
  })
  .superRefine((data, ctx) => {
    if (!data.isStudent) return;

    if (data.kind === "college") {
      if (!data.degree) {
        ctx.addIssue({
          code: "custom",
          path: ["degree"],
          message: "Please select your Degree.",
        });
        return;
      }
      const allowedCourses = COURSES_BY_DEGREE[data.degree];
      if (!allowedCourses) {
        ctx.addIssue({
          code: "custom",
          path: ["degree"],
          message: "Please select a valid Degree.",
        });
        return;
      }
      if (!data.course || !allowedCourses.includes(data.course)) {
        ctx.addIssue({
          code: "custom",
          path: ["course"],
          message: `Please select a valid Course for ${data.degree}.`,
        });
      }
    } else if (data.kind === "school") {
      if (!data.klass || !CLASSES.includes(data.klass)) {
        ctx.addIssue({
          code: "custom",
          path: ["klass"],
          message: "Please select your Class.",
        });
      }
      if (!data.board || !BOARDS.includes(data.board)) {
        ctx.addIssue({
          code: "custom",
          path: ["board"],
          message: "Please select your Board.",
        });
      }
    }
  });

export const fileCategorySchema = z.enum(FILE_CATEGORIES, {
  error: "File category must be syllabus, notes, or textbook.",
});

export const topicCheckQuestionSchema = z.object({
  id: z.string().trim().min(1).max(120),
  question: z.string().trim().min(1).max(1000),
  options: z.array(z.string().trim().min(1).max(400)).min(2).max(4),
  answer: z.number().int().min(0).max(3),
  explanation: z.string().max(1000).optional().default(""),
});

export const topicInputSchema = z.object({
  id: z.string().max(120).optional(),
  title: z.string().trim().min(1).max(200),
  priority: z.enum(PRIORITY_VALUES).optional(),
  reason: z.string().max(600).optional(),
  summary: z.string().max(3000).optional(),
  points: z.array(z.string().max(600)).max(20).optional(),
  checkQuestions: z.array(topicCheckQuestionSchema).max(4).optional(),
  sourceFileIds: z.array(z.string().max(120)).max(50).optional(),
  sourceFileNames: z.array(z.string().max(220)).max(50).optional(),
  mastery: z.number().min(0).max(100).optional(),
});

export const studyGuideItemSchema = z.object({
  topicId: z.string().trim().min(1).max(120),
  order: z.number().int().min(1).max(100),
  title: z.string().trim().min(1).max(200),
  priority: z.enum(PRIORITY_VALUES),
  reason: z.string().max(600).optional().default(""),
  summary: z.string().max(3000).optional().default(""),
  points: z.array(z.string().max(600)).max(20).optional().default([]),
  checkQuestions: z.array(topicCheckQuestionSchema).max(4).optional(),
  sourceFileIds: z.array(z.string().max(120)).max(50).optional(),
  sourceFileNames: z.array(z.string().max(220)).max(50).optional(),
  estimatedTime: z.string().max(100).optional().default("45 mins"),
  tips: z.string().max(1000).optional().default(""),
});

export const expectedQuestionSchema = z.object({
  id: z.string().trim().min(1).max(120),
  question: z.string().trim().min(1).max(1500),
  topicTitle: z.string().trim().min(1).max(200),
  priority: z.enum(PRIORITY_VALUES),
  marks: z.number().int().min(1).max(200),
  type: z.enum(["Long Answer", "Short Answer", "Problem"]),
});

export const quizQuestionSchema = z.object({
  id: z.string().trim().min(1).max(120),
  topicId: z.string().max(120).optional(),
  topicTitle: z.string().trim().min(1).max(200),
  question: z.string().trim().min(1).max(1500),
  options: z.array(z.string().trim().min(1).max(600)).min(2).max(6),
  answer: z.number().int().min(0).max(5),
  explanation: z.string().max(1500).optional().default(""),
});

export const flashcardSchema = z.object({
  id: z.string().trim().min(1).max(120),
  topicTitle: z.string().trim().min(1).max(200),
  priority: z.enum(PRIORITY_VALUES),
  front: z.string().trim().min(1).max(1000),
  back: z.string().trim().min(1).max(2500),
  hint: z.string().max(400).optional().default(""),
});

export const createSubjectSchema = z.object({
  id: safeId.optional(),
  name: z
    .string({ error: "Subject name is required." })
    .trim()
    .min(1, "Subject name is required.")
    .max(150, "Subject name must be under 150 characters."),
  kind: z.enum(["school", "college"]).optional().default("college"),
  course: cleanText(100).optional().default(""),
  degree: cleanText(100).optional().default(""),
  klass: cleanText(100).optional().default(""),
  board: cleanText(100).optional().default(""),
  examInDays: z.coerce
    .number()
    .int("Days until exam must be a whole number.")
    .min(1, "Days until exam must be between 1 and 365.")
    .max(365, "Days until exam must be between 1 and 365.")
    .optional()
    .default(30),
  fileName: z.string().trim().max(220).nullable().optional().default(null),
  syllabusId: z.string().trim().max(120).nullable().optional().default(null),
  syllabusText: cleanText(80000).optional().default(""),
  topics: z.array(topicInputSchema).max(50).optional().default([]),
  studyGuide: z.array(studyGuideItemSchema).max(50).optional().default([]),
  expectedQuestions: z.array(expectedQuestionSchema).max(60).optional().default([]),
  quiz: z.array(quizQuestionSchema).max(50).optional().default([]),
  flashcards: z.array(flashcardSchema).max(60).optional().default([]),
  isGenerated: z.boolean().optional().default(true),
});

export const updateSubjectSchema = z
  .object({
    name: z.string().trim().min(1).max(150).optional(),
    examInDays: z.coerce.number().int().min(1).max(365).optional(),
    fileName: z.string().trim().max(220).nullable().optional(),
    syllabusText: cleanText(80000).optional(),
    topics: z.array(topicInputSchema).max(50).optional(),
    studyGuide: z.array(studyGuideItemSchema).max(50).optional(),
    expectedQuestions: z.array(expectedQuestionSchema).max(60).optional(),
    quiz: z.array(quizQuestionSchema).max(50).optional(),
    flashcards: z.array(flashcardSchema).max(60).optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "No fields provided to update.",
  });

export const toggleCompletedSchema = z.object({
  topicId: z
    .string({ error: "Topic ID is required." })
    .trim()
    .min(1, "Topic ID is required.")
    .max(120),
  completed: z.boolean().optional(),
});

export const generateTopicQuestionsSchema = z.object({
  fileId: safeId.optional(),
});

export const answerTopicQuestionSchema = z.object({
  questionId: z
    .string({ error: "Question ID is required." })
    .trim()
    .min(1, "Question ID is required.")
    .max(120),
  selectedIndex: z
    .number({ error: "Please select an answer option." })
    .int("Selected option must be a whole number.")
    .min(0, "Selected option is invalid.")
    .max(3, "Selected option is invalid."),
  fileId: safeId.optional(),
});

export const updateSubjectFileMaterialSchema = z
  .object({
    quiz: z.array(quizQuestionSchema).max(50).optional(),
    flashcards: z.array(flashcardSchema).max(60).optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "No fields provided to update.",
  });

export const quizTopicResultSchema = z.object({
  topicId: z.string().max(120).optional(),
  topicTitle: z.string().trim().min(1).max(200),
  correct: z.number().int().min(0).max(100),
  total: z.number().int().min(1).max(100),
});

export const quizAttemptSchema = z.object({
  percent: z.number().int().min(0).max(100),
  correct: z.number().int().min(0).max(100),
  total: z.number().int().min(1).max(100),
  topicResults: z.array(quizTopicResultSchema).max(50).optional().default([]),
});

export const CHAT_PROVIDERS = ["gemini", "groq", "ollama"];

export const chatProviderSchema = z.enum(CHAT_PROVIDERS, {
  error: "Please choose Gemini, Groq, or Ollama.",
});

export const chatMessageSchema = z.object({
  role: z.enum(["user", "ai", "assistant", "model"]),
  text: z.string().trim().min(1).max(6000),
  provider: chatProviderSchema.optional(),
});

export const createChatSchema = z.object({
  id: safeId.optional(),
  subjectId: safeId.nullable().optional().default(null),
  title: z.string().trim().min(1, "Chat title is required.").max(120),
  messages: z.array(chatMessageSchema).max(200).optional().default([]),
});

export const updateChatSchema = z
  .object({
    title: z.string().trim().min(1).max(120).optional(),
    messages: z.array(chatMessageSchema).max(200).optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "No fields provided to update.",
  });

export const appendChatMessageSchema = chatMessageSchema;

export const createPaperSchema = z.object({
  id: safeId.optional(),
  subjectId: safeId.nullable().optional().default(null),
  name: z.string().trim().min(1, "Paper name is required.").max(220),
  text: z.string().max(200000).optional().default(""),
  pageCount: z.coerce.number().int().min(1).max(2000).optional().default(1),
  size: z.coerce.number().int().min(0).max(20 * 1024 * 1024).optional().default(0),
  uploadedAt: z.string().trim().max(60).optional(),
});

export const analyzeSchema = z.object({
  syllabusText: z
    .string({ error: "Syllabus text is required." })
    .transform((v) => v.trim())
    .refine((v) => v.length >= 20, "Syllabus text is too short to analyze. Please upload a PDF with more content.")
    .refine((v) => v.length <= 80000, "Syllabus text is too long (max 80,000 characters)."),
  subject: z
    .string({ error: "Subject name is required." })
    .trim()
    .min(1, "Subject name is required.")
    .max(150, "Subject name must be under 150 characters."),
  kind: z.enum(["school", "college"]).optional().default("college"),
  course: cleanText(100).optional().default(""),
  degree: cleanText(100).optional().default(""),
  klass: cleanText(100).optional().default(""),
  board: cleanText(100).optional().default(""),
});

export const chatSchema = z.object({
  provider: chatProviderSchema.optional().default("gemini"),
  message: z
    .string({ error: "Please enter a question." })
    .trim()
    .min(1, "Please enter a question.")
    .max(2000, "Question must be under 2,000 characters."),
  history: z.array(chatMessageSchema).max(20).optional().default([]),
  syllabusText: cleanText(80000).optional().default(""),
  subject: cleanText(150).optional().default(""),
  kind: z.enum(["school", "college"]).optional().default("college"),
  course: cleanText(100).optional().default(""),
  degree: cleanText(100).optional().default(""),
  klass: cleanText(100).optional().default(""),
  board: cleanText(100).optional().default(""),
  topics: z.array(topicInputSchema).max(40).optional().default([]),
});

export const quizSchema = z.object({
  syllabusText: cleanText(80000).optional().default(""),
  subject: z
    .string({ error: "Subject name is required." })
    .trim()
    .min(1, "Subject name is required.")
    .max(150),
  topics: z.array(topicInputSchema).max(40).optional().default([]),
  count: z.coerce.number().int().min(3).max(15).optional().default(6),
});

export const flashcardsSchema = z.object({
  syllabusText: cleanText(80000).optional().default(""),
  subject: z
    .string({ error: "Subject name is required." })
    .trim()
    .min(1, "Subject name is required.")
    .max(150),
  topics: z.array(topicInputSchema).max(40).optional().default([]),
  count: z.coerce.number().int().min(3).max(20).optional().default(8),
});

export function formatZodError(error) {
  const first = error.issues?.[0];
  return first?.message ?? "Invalid request data.";
}
