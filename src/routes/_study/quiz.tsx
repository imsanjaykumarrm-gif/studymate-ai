import { Link, createFileRoute } from "@tanstack/react-router";
import { AlertCircle, Lightbulb, RotateCcw, Sparkles } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { EmptySubjectState } from "@/components/empty-subject";
import { PageHeader } from "@/components/page-header";
import {
  AnimatedTick,
  BookReadingLoader,
  CountUp,
  EmptyStateIllustration,
} from "@/components/study-animations";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { useStudy } from "@/context/study-context";
import { errorMessage, generateQuiz } from "@/lib/api";
import { pageHead } from "@/lib/seo";
import { scoreQuiz, type Subject } from "@/lib/study-data";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_study/quiz")({
  head: () => pageHead("Quiz", "Test yourself with AI-generated multiple-choice questions."),
  component: QuizPage,
});

function QuizPage() {
  const { currentSubject, activeFileIdBySubject, setActiveFileId } = useStudy();

  const activeFileId = currentSubject ? (activeFileIdBySubject[currentSubject.id] ?? null) : null;
  const activeFile =
    currentSubject && activeFileId
      ? (currentSubject.files ?? []).find((f) => f.id === activeFileId && f.isGenerated) ?? null
      : null;

  if (
    !currentSubject ||
    (!currentSubject.syllabusText && (!currentSubject.topics || currentSubject.topics.length === 0))
  ) {
    return (
      <div>
        <PageHeader
          title="Quiz"
          description="AI-generated multiple-choice questions from your syllabus."
        />
        <EmptySubjectState />
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title="Quiz"
        description={
          activeFile
            ? `${currentSubject.name} · Showing ${activeFile.fileName}`
            : `Multiple-choice questions generated from ${currentSubject.name}.`
        }
        action={
          activeFile ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setActiveFileId(currentSubject.id, null)}
            >
              Show all files
            </Button>
          ) : undefined
        }
      />
      <QuizRunner
        key={`${currentSubject.id}:${activeFile?.id ?? "all"}`}
        subject={currentSubject}
        activeFileId={activeFile?.id ?? null}
        fileQuiz={activeFile?.quiz}
        fileTopics={activeFile?.topics}
      />
    </div>
  );
}

function QuizRunner({
  subject,
  activeFileId,
  fileQuiz,
  fileTopics,
}: {
  subject: Subject;
  activeFileId: string | null;
  fileQuiz?: Subject["quiz"];
  fileTopics?: Subject["topics"];
}) {
  const { updateSubject, updateSubjectFileMaterial, addQuizAttempt } = useStudy();
  const questions = activeFileId ? (fileQuiz ?? []) : (subject.quiz ?? []);
  const activeTopics = activeFileId ? (fileTopics ?? []) : (subject.topics ?? []);

  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<(number | null)[]>(() => questions.map(() => null));
  const [finished, setFinished] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const handleGenerate = async () => {
    setLoading(true);
    setError("");
    try {
      const result = await generateQuiz({
        syllabusText: subject.syllabusText ?? "",
        subject: subject.name,
        topics: activeTopics.map((topic) => ({
          id: topic.id,
          title: topic.title,
          priority: topic.priority,
          summary: topic.summary,
          points: topic.points,
          ...(topic.reason ? { reason: topic.reason } : {}),
        })),
        count: 6,
      });

      if (activeFileId) {
        await updateSubjectFileMaterial(subject.id, activeFileId, { quiz: result.questions });
      } else {
        await updateSubject(subject.id, { quiz: result.questions });
      }
      setAnswers(result.questions.map(() => null));
      setIndex(0);
      setFinished(false);
      toast.success(`Generated ${result.questions.length} quiz questions`);
    } catch (err) {
      const msg = errorMessage(err, "Could not generate quiz questions. Please try again.");
      setError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  const restart = () => {
    setAnswers(questions.map(() => null));
    setIndex(0);
    setFinished(false);
  };

  if (loading) {
    return (
      <Card className="animate-card-rise mx-auto flex max-w-2xl flex-col items-center justify-center p-10 text-center">
        <BookReadingLoader
          title="Generating your quiz…"
          subtitle={`Creating multiple-choice questions from your ${subject.name} syllabus.`}
        />
      </Card>
    );
  }

  if (questions.length === 0) {
    return (
      <Card className="animate-card-rise mx-auto flex max-w-2xl flex-col items-center justify-center border-dashed border-primary/25 p-8 text-center sm:p-10">
        <EmptyStateIllustration variant="quiz" />
        <h2 className="mt-4 text-xl font-bold">Ready to test yourself?</h2>
        <p className="mt-1 max-w-md text-sm text-muted-foreground">
          Generate a fresh set of multiple-choice questions based on your {subject.name} topics.
        </p>
        {error ? (
          <p
            role="alert"
            className="mt-4 flex items-start gap-2 rounded-xl bg-destructive/10 px-3 py-2 text-left text-sm font-medium text-destructive"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </p>
        ) : null}
        <Button onClick={() => void handleGenerate()} className="mt-5">
          <Sparkles className="h-4 w-4" /> Generate Quiz
        </Button>
      </Card>
    );
  }

  const current = questions[index];
  const picked = answers[index] ?? null;
  const result = scoreQuiz(questions, answers);

  if (finished) {
    const encouragingNote =
      result.percent >= 80
        ? "Strong work! You have a solid grasp of this material."
        : result.percent >= 50
          ? "Good progress! A quick review of the highlighted notes below will help lock it in."
          : "Great first run — every attempt helps it stick. Review the notes below and try again anytime.";

    return (
      <div className="animate-page-enter space-y-6">
        <Card className="p-6 text-center sm:p-8">
          <p className="text-sm font-semibold text-muted-foreground">Your score</p>
          <p
            className="animate-gentle-pop mt-2 text-6xl font-bold text-primary"
            data-testid="quiz-score"
          >
            <CountUp value={result.percent} suffix="%" />
          </p>
          <p className="mt-2 text-sm font-semibold">
            {result.correct} of {result.total} correct
          </p>
          <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">{encouragingNote}</p>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            <Button onClick={restart}>
              <RotateCcw className="h-4 w-4" /> Retake quiz
            </Button>
            <Button variant="secondary" onClick={() => void handleGenerate()}>
              <Sparkles className="h-4 w-4 text-highlight" /> New AI quiz
            </Button>
            <Button asChild variant="outline">
              <Link to="/study-guide">Revise in Study Guide</Link>
            </Button>
          </div>
        </Card>
        <div className="space-y-3">
          {questions.map((question, i) => {
            const correct = answers[i] === question.answer;
            const chosen = answers[i];
            return (
              <Card
                key={question.id}
                style={{ animationDelay: `${Math.min(i * 55, 320)}ms` }}
                className={cn(
                  "animate-card-rise p-4",
                  correct ? "border-success/40 bg-success/[0.03]" : "border-highlight/40 bg-highlight/[0.04]",
                )}
              >
                <p className="flex items-start gap-2.5 font-semibold">
                  {correct ? (
                    <AnimatedTick className="mt-0.5 h-5 w-5 shrink-0 text-success" />
                  ) : (
                    <Lightbulb className="mt-0.5 h-5 w-5 shrink-0 text-highlight" />
                  )}
                  <span className="min-w-0">{question.question}</span>
                </p>
                <p className="mt-2 pl-7 text-sm text-muted-foreground">
                  {correct ? "Correct: " : "Correct answer: "}
                  <span className="font-bold text-foreground">
                    {question.options[question.answer]}
                  </span>
                  {!correct && chosen !== null && chosen !== undefined
                    ? ` · You chose: ${question.options[chosen] ?? ""}`
                    : ""}
                </p>
                {question.explanation ? (
                  <p className="mt-1.5 pl-7 text-xs text-muted-foreground">
                    {question.explanation}
                  </p>
                ) : null}
              </Card>
            );
          })}
        </div>
      </div>
    );
  }

  if (!current) return null;
  const last = index === questions.length - 1;

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div className="flex justify-end">
        <Button variant="outline" size="sm" onClick={() => void handleGenerate()}>
          <Sparkles className="h-4 w-4" /> Generate new quiz
        </Button>
      </div>
      {error ? (
        <p
          role="alert"
          className="flex items-start gap-2 rounded-xl bg-destructive/10 px-3 py-2 text-sm font-medium text-destructive"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </p>
      ) : null}
      <Card key={current.id} className="animate-page-enter p-5 sm:p-7">
        <div className="flex items-center justify-between gap-3 text-sm font-semibold text-muted-foreground">
          <span>
            Question {index + 1} of {questions.length}
          </span>
          <span className="truncate">{current.topicTitle}</span>
        </div>
        <Progress
          className="mt-3 h-2.5"
          value={((index + 1) / questions.length) * 100}
          aria-label="Quiz progress"
        />
        <h2 className="mt-6 text-lg font-bold leading-snug sm:text-xl">{current.question}</h2>
        <div className="mt-4 space-y-2.5" role="radiogroup" aria-label="Answer options">
          {current.options.map((option, i) => (
            <button
              key={`${current.id}-${i}`}
              type="button"
              role="radio"
              aria-checked={picked === i}
              onClick={() =>
                setAnswers((prev) => prev.map((value, j) => (j === index ? i : value)))
              }
              className={cn(
                "flex w-full cursor-pointer items-center gap-3 rounded-xl border px-4 py-3 text-left text-sm font-medium outline-hidden transition-[color,background-color,border-color,transform] duration-150 active:scale-[0.985] focus-visible:ring-2 focus-visible:ring-ring",
                picked === i
                  ? "animate-gentle-pop border-primary bg-accent text-accent-foreground ring-1 ring-primary/25"
                  : "bg-card hover:border-primary/40 hover:bg-accent/60",
              )}
            >
              <span
                className={cn(
                  "flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-xs font-bold transition-colors duration-150",
                  picked === i && "border-primary bg-primary text-primary-foreground",
                )}
              >
                {String.fromCharCode(65 + i)}
              </span>
              {option}
            </button>
          ))}
        </div>
        <div className="mt-6 flex justify-between gap-2">
          <Button variant="outline" disabled={index === 0} onClick={() => setIndex(index - 1)}>
            Back
          </Button>
          <Button
            disabled={picked === null}
            onClick={() => {
              if (last) {
                const topicMap = new Map<
                  string,
                  { topicId?: string; topicTitle: string; correct: number; total: number }
                >();
                questions.forEach((question, i) => {
                  const key = (
                    question.topicId ||
                    question.topicTitle ||
                    subject.name
                  ).toLowerCase();
                  const entry = topicMap.get(key) ?? {
                    ...(question.topicId ? { topicId: question.topicId } : {}),
                    topicTitle: question.topicTitle || subject.name,
                    correct: 0,
                    total: 0,
                  };
                  entry.total += 1;
                  if (answers[i] === question.answer) entry.correct += 1;
                  topicMap.set(key, entry);
                });

                setFinished(true);
                void addQuizAttempt(subject.id, {
                  percent: result.percent,
                  correct: result.correct,
                  total: result.total,
                  topicResults: Array.from(topicMap.values()),
                }).catch((err) => {
                  toast.error(errorMessage(err, "Could not save your quiz score."));
                });
              } else {
                setIndex(index + 1);
              }
            }}
          >
            {last ? "Finish quiz" : "Next"}
          </Button>
        </div>
      </Card>
    </div>
  );
}
