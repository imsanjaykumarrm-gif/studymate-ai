import { describe, expect, it } from "vitest";

import { sampleSubjects, scoreQuiz, sortByPriority, subjectMeta } from "@/lib/study-data";

describe("study rules", () => {
  it("puts high-priority topics first in the study guide", () => {
    const sorted = sortByPriority([
      { priority: "Low" as const },
      { priority: "High" as const },
      { priority: "Medium" as const },
      { priority: "High" as const },
    ]);
    expect(sorted.map((topic) => topic.priority)).toEqual(["High", "High", "Medium", "Low"]);
  });

  it("scores a quiz from the correct answers", () => {
    const questions = [{ answer: 0 }, { answer: 2 }, { answer: 1 }, { answer: 3 }];
    expect(scoreQuiz(questions, [0, 2, 0, null])).toEqual({ correct: 2, total: 4, percent: 50 });
  });

  it("shows Class and Board for school students, Course and Degree for college", () => {
    const school = sampleSubjects("school")[0];
    const college = sampleSubjects("college")[0];
    expect(school && subjectMeta(school)).toBe("Class 10 · CBSE");
    expect(college && subjectMeta(college)).toBe("CSE · BE");
  });
});
