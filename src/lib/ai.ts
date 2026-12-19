import { sortByPriority, type Subject, type Topic } from "./study-data";

export const QUICK_PROMPTS = [
  "Summarize syllabus",
  "Explain first topic",
  "Give important questions",
];

function explain(topic: Topic): string {
  return `${topic.title}\n\n${topic.summary}\n\nKey points to remember:\n${topic.points
    .map((p) => `• ${p}`)
    .join("\n")}`;
}

/** Sample answers written from the subject's study material; no real AI is called. */
export function answerFor(prompt: string, subject: Subject, topics: Topic[]): string {
  const text = prompt.toLowerCase();
  const named = topics.find((topic) => text.includes(topic.title.toLowerCase()));
  if (named) return explain(named);

  if (text.includes("summar")) {
    return `Your ${subject.name} syllabus has ${topics.length} main topics:\n${topics
      .map((topic, i) => `${i + 1}. ${topic.title} (${topic.priority} priority)`)
      .join("\n")}\n\nStart with the high-priority topics; they carry the most marks.`;
  }
  if (text.includes("question")) {
    return `Important questions for ${subject.name}:\n${sortByPriority(topics)
      .map((topic, i) => `${i + 1}. ${topic.question}`)
      .join("\n")}\n\nTry the Quiz page to test yourself on these.`;
  }
  const first = topics[0];
  if (first && (text.includes("first") || text.includes("explain"))) return explain(first);

  const top = sortByPriority(topics)[0];
  return `Based on your ${subject.name} syllabus, the best place to look is ${
    top ? `"${top.title}"` : "the first unit"
  }. Ask me to explain a topic by name, summarize the syllabus or list important questions.`;
}
