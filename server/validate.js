import { z } from "zod";

export const PRIORITY_VALUES = ["High", "Medium", "Low"];

const cleanText = (max) =>
  z
    .string()
    .transform((v) => v.trim())
    .refine((v) => v.length <= max, `Text must be at most ${max.toLocaleString()} characters.`);

export const topicInputSchema = z.object({
  id: z.string().max(100).optional(),
  title: z.string().trim().min(1).max(200),
  priority: z.enum(PRIORITY_VALUES).optional(),
  reason: z.string().max(500).optional(),
  summary: z.string().max(2000).optional(),
  points: z.array(z.string().max(500)).max(15).optional(),
});

export const analyzeSchema = z.object({
  syllabusText: z
    .string({ required_error: "Syllabus text is required." })
    .transform((v) => v.trim())
    .refine((v) => v.length >= 20, "Syllabus text is too short to analyze. Please upload a PDF with more content.")
    .refine((v) => v.length <= 80000, "Syllabus text is too long (max 80,000 characters)."),
  subject: z
    .string({ required_error: "Subject name is required." })
    .trim()
    .min(1, "Subject name is required.")
    .max(150, "Subject name must be under 150 characters."),
  kind: z.enum(["school", "college"]).optional().default("college"),
  course: cleanText(100).optional().default(""),
  degree: cleanText(100).optional().default(""),
  klass: cleanText(100).optional().default(""),
  board: cleanText(100).optional().default(""),
});

export const chatMessageSchema = z.object({
  role: z.enum(["user", "ai", "assistant", "model"]),
  text: z.string().trim().min(1).max(6000),
});

export const chatSchema = z.object({
  message: z
    .string({ required_error: "Please enter a question." })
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
    .string({ required_error: "Subject name is required." })
    .trim()
    .min(1, "Subject name is required.")
    .max(150),
  topics: z.array(topicInputSchema).max(40).optional().default([]),
  count: z.coerce.number().int().min(3).max(15).optional().default(6),
});

export const flashcardsSchema = z.object({
  syllabusText: cleanText(80000).optional().default(""),
  subject: z
    .string({ required_error: "Subject name is required." })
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
