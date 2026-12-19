import { Link, createFileRoute } from "@tanstack/react-router";
import { CheckCircle2, RotateCcw, XCircle } from "lucide-react";
import { useState } from "react";

import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { useStudy } from "@/context/study-context";
import { pageHead } from "@/lib/seo";
import { getTopics, scoreQuiz, type Subject } from "@/lib/study-data";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_study/quiz")({
  head: () => pageHead("Quiz", "Test yourself with multiple-choice questions and see your score."),
  component: QuizPage,
});

function QuizPage() {
  const { currentSubject } = useStudy();
  return (
    <div>
      <PageHeader
        title="Quiz"
        description={`Multiple-choice questions from ${currentSubject.name}.`}
      />
      <QuizRunner key={currentSubject.id} subject={currentSubject} />
    </div>
  );
}

function QuizRunner({ subject }: { subject: Subject }) {
  const { addQuizScore } = useStudy();
  const questions = getTopics(subject);
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<(number | null)[]>(() => questions.map(() => null));
  const [finished, setFinished] = useState(false);

  const current = questions[index];
  const picked = answers[index] ?? null;
  const result = scoreQuiz(questions, answers);

  const restart = () => {
    setAnswers(questions.map(() => null));
    setIndex(0);
    setFinished(false);
  };

  if (finished) {
    return (
      <div className="space-y-6">
        <Card className="p-6 text-center sm:p-8">
          <p className="text-sm font-semibold text-muted-foreground">Your score</p>
          <p className="mt-2 text-6xl font-extrabold text-accent-foreground" data-testid="quiz-score">
            {result.percent}%
          </p>
          <p className="mt-2 text-sm font-medium">
            {result.correct} of {result.total} correct
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            <Button onClick={restart}>
              <RotateCcw className="h-4 w-4" /> Try again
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
              <Card key={question.id} className="p-4">
                <p className="flex items-start gap-2 font-semibold">
                  {correct ? (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" />
                  ) : (
                    <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
                  )}
                  <span className="min-w-0">{question.question}</span>
                </p>
                <p className="mt-2 pl-6 text-sm text-muted-foreground">
                  {correct ? "Correct: " : "Correct answer: "}
                  <span className="font-semibold text-foreground">
                    {question.options[question.answer]}
                  </span>
                  {!correct && chosen !== null && chosen !== undefined
                    ? ` · You chose: ${question.options[chosen] ?? ""}`
                    : ""}
                </p>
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
    <Card className="mx-auto max-w-2xl p-5 sm:p-7">
      <div className="flex items-center justify-between gap-3 text-sm font-semibold text-muted-foreground">
        <span>
          Question {index + 1} of {questions.length}
        </span>
        <span className="truncate">{current.title}</span>
      </div>
      <Progress
        className="mt-3"
        value={((index + 1) / questions.length) * 100}
        aria-label="Quiz progress"
      />
      <h2 className="mt-6 text-lg font-bold leading-snug">{current.question}</h2>
      <div className="mt-4 space-y-2.5" role="radiogroup" aria-label="Answer options">
        {current.options.map((option, i) => (
          <button
            key={option}
            type="button"
            role="radio"
            aria-checked={picked === i}
            onClick={() => setAnswers((prev) => prev.map((value, j) => (j === index ? i : value)))}
            className={cn(
              "flex w-full items-center gap-3 rounded-xl border px-4 py-3 text-left text-sm font-medium outline-hidden transition-colors focus-visible:ring-2 focus-visible:ring-ring",
              picked === i ? "border-primary bg-accent text-accent-foreground" : "bg-card hover:bg-accent/60",
            )}
          >
            <span
              className={cn(
                "flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-xs font-bold",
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
              addQuizScore(subject.id, result.percent);
              setFinished(true);
            } else {
              setIndex(index + 1);
            }
          }}
        >
          {last ? "Finish quiz" : "Next"}
        </Button>
      </div>
    </Card>
  );
}
