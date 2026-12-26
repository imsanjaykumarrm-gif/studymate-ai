import { createFileRoute } from "@tanstack/react-router";
import {
  AlertCircle,
  Clock,
  HelpCircle,
  Lightbulb,
  Loader2,
  Sparkles,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { EmptySubjectState } from "@/components/empty-subject";
import { PageHeader } from "@/components/page-header";
import { PriorityBadge } from "@/components/priority-badge";
import {
  AnimatedTick,
  CelebrationBurst,
  ScrollReveal,
} from "@/components/study-animations";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Progress } from "@/components/ui/progress";
import { useStudy } from "@/context/study-context";
import { errorMessage } from "@/lib/api";
import { pageHead } from "@/lib/seo";
import { sortByPriority, type StudyGuideItem, type TopicCheckQuestion } from "@/lib/study-data";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_study/study-guide")({
  head: () =>
    pageHead("Study Guide", "Short explanations of every topic, with high-priority topics first."),
  component: StudyGuidePage,
});

type AnswerFeedback = {
  selectedIndex: number;
  correct: boolean;
  newlyCompleted: boolean;
  correctIndex: number;
  explanation: string;
};

function TopicCheckBlock({
  subjectId,
  fileId,
  topic,
  completed,
}: {
  subjectId: string;
  fileId: string | null;
  topic: StudyGuideItem;
  completed: boolean;
}) {
  const { generateTopicQuestions, answerTopicQuestion } = useStudy();
  const questions: TopicCheckQuestion[] = topic.checkQuestions ?? [];

  const [loadingQuestions, setLoadingQuestions] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [submittingId, setSubmittingId] = useState<string | null>(null);
  const [feedbackByQ, setFeedbackByQ] = useState<Record<string, AnswerFeedback>>({});

  const handleOpenTopicQuestions = async () => {
    setLoadingQuestions(true);
    setLoadError("");
    try {
      await generateTopicQuestions(subjectId, topic.topicId, fileId);
    } catch (err) {
      const msg = errorMessage(err, "Could not load questions for this topic. Please try again.");
      setLoadError(msg);
      toast.error(msg);
    } finally {
      setLoadingQuestions(false);
    }
  };

  const handleSelectOption = async (question: TopicCheckQuestion, optionIndex: number) => {
    if (submittingId) return;
    setSubmittingId(question.id);
    try {
      const res = await answerTopicQuestion(subjectId, topic.topicId, {
        questionId: question.id,
        selectedIndex: optionIndex,
        fileId,
      });
      setFeedbackByQ((prev) => ({
        ...prev,
        [question.id]: {
          selectedIndex: optionIndex,
          correct: res.correct,
          newlyCompleted: res.newlyCompleted,
          correctIndex: res.correctIndex,
          explanation: res.explanation,
        },
      }));
      if (res.correct) {
        if (res.newlyCompleted) {
          toast.success(`Topic completed: ${topic.title}`);
        } else {
          toast.success("Correct answer!");
        }
      }
    } catch (err) {
      toast.error(errorMessage(err, "Could not check your answer. Please try again."));
    } finally {
      setSubmittingId(null);
    }
  };

  if (questions.length === 0) {
    return (
      <div className="mt-4 rounded-xl border border-dashed bg-muted/30 p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
            <HelpCircle className="h-4 w-4 shrink-0 text-primary" />
            <span>Open this topic&apos;s 2 quick check questions to earn completion.</span>
          </div>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={loadingQuestions}
            onClick={() => void handleOpenTopicQuestions()}
          >
            {loadingQuestions ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Sparkles className="h-3.5 w-3.5" />
            )}
            {loadingQuestions ? "Generating…" : "Open topic quiz"}
          </Button>
        </div>
        {loadError ? (
          <p role="alert" className="mt-2 flex items-center gap-1.5 text-xs text-destructive">
            <AlertCircle className="h-3.5 w-3.5 shrink-0" />
            <span>{loadError}</span>
          </p>
        ) : null}
      </div>
    );
  }

  return (
    <div className="mt-4 space-y-3 rounded-xl border bg-muted/25 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-muted-foreground">
          <HelpCircle className="h-3.5 w-3.5 text-primary" />
          Quick Check ({questions.length} question{questions.length === 1 ? "" : "s"})
        </p>
        <p className="text-[11px] font-medium text-muted-foreground">
          {completed
            ? "Topic completed"
            : "Answer at least 1 question correctly to mark this topic completed"}
        </p>
      </div>

      {questions.map((question, qIdx) => {
        const feedback = feedbackByQ[question.id];
        const isSubmitting = submittingId === question.id;

        return (
          <div key={question.id} className="rounded-xl border bg-card p-3.5">
            <p className="text-sm font-semibold leading-snug">
              <span className="text-muted-foreground">Q{qIdx + 1}.</span> {question.question}
            </p>
            <div
              className="mt-2.5 grid gap-2 sm:grid-cols-2"
              role="group"
              aria-label={`Options for question ${qIdx + 1}`}
            >
              {question.options.map((option, optIdx) => {
                const isSelected = feedback?.selectedIndex === optIdx;
                const isCorrectSelected = isSelected && feedback.correct;
                const isWrongSelected = isSelected && !feedback.correct;
                const showCorrectAnswer =
                  Boolean(feedback && !feedback.correct && feedback.correctIndex === optIdx);

                return (
                  <button
                    key={`${question.id}-${optIdx}`}
                    type="button"
                    disabled={isSubmitting || Boolean(feedback?.correct)}
                    onClick={() => void handleSelectOption(question, optIdx)}
                    className={cn(
                      "flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-left text-xs font-medium transition-[color,background-color,border-color,transform] duration-150 active:scale-[0.98] outline-hidden focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-80",
                      isCorrectSelected && "animate-gentle-pop border-success bg-success/12 text-success",
                      isWrongSelected && "animate-soft-nudge border-highlight/60 bg-highlight/12 text-highlight-foreground",
                      showCorrectAnswer && "border-success/60 bg-success/8 text-success",
                      !isSelected && !showCorrectAnswer && "bg-background hover:border-primary/40 hover:bg-accent/60",
                    )}
                  >
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-[10px] font-bold">
                      {String.fromCharCode(65 + optIdx)}
                    </span>
                    <span className="min-w-0 flex-1">{option}</span>
                  </button>
                );
              })}
            </div>

            {feedback ? (
              <div
                role="status"
                className={cn(
                  "animate-fade-in mt-2.5 flex items-start gap-2 rounded-lg px-3 py-2 text-xs font-medium",
                  feedback.correct
                    ? "bg-success/12 text-success ring-1 ring-success/20"
                    : "bg-highlight/12 text-highlight-foreground ring-1 ring-highlight/25",
                )}
              >
                {feedback.correct ? (
                  <AnimatedTick className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                ) : (
                  <Lightbulb className="mt-0.5 h-3.5 w-3.5 shrink-0 text-highlight" />
                )}
                <div>
                  <p className="font-bold">
                    {feedback.correct
                      ? feedback.newlyCompleted
                        ? "Topic completed"
                        : "Correct!"
                      : "Incorrect — try another option or the other question."}
                  </p>
                  {feedback.explanation ? (
                    <p className="mt-0.5 text-foreground/85">{feedback.explanation}</p>
                  ) : null}
                </div>
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

function StudyGuidePage() {
  const { currentSubject, completed, activeFileIdBySubject, setActiveFileId } = useStudy();
  const prevDoneRef = useRef<Set<string>>(new Set());
  const hydratedSubjectRef = useRef<string | null>(null);
  const [celebratingIds, setCelebratingIds] = useState<Set<string>>(() => new Set());

  const activeSubjectId = currentSubject?.id ?? null;
  const completedKey = activeSubjectId ? (completed[activeSubjectId] ?? []).join(",") : "";

  useEffect(() => {
    if (!activeSubjectId) return;
    const ids = completedKey ? completedKey.split(",") : [];
    const currentSet = new Set(ids);

    // On first visit/switch to a subject, record existing completed IDs without bursting them all
    if (hydratedSubjectRef.current !== activeSubjectId) {
      hydratedSubjectRef.current = activeSubjectId;
      prevDoneRef.current = currentSet;
      return;
    }

    const newlyAdded: string[] = [];
    currentSet.forEach((id) => {
      if (!prevDoneRef.current.has(id)) newlyAdded.push(id);
    });
    prevDoneRef.current = currentSet;

    if (newlyAdded.length === 0) return;

    setCelebratingIds((prev) => {
      const next = new Set(prev);
      newlyAdded.forEach((id) => next.add(id));
      return next;
    });

    const timer = window.setTimeout(() => {
      setCelebratingIds((prev) => {
        const next = new Set(prev);
        newlyAdded.forEach((id) => next.delete(id));
        return next;
      });
    }, 1000);

    return () => window.clearTimeout(timer);
  }, [activeSubjectId, completedKey]);

  const activeFileId = currentSubject ? (activeFileIdBySubject[currentSubject.id] ?? null) : null;
  const activeFile =
    currentSubject && activeFileId
      ? (currentSubject.files ?? []).find((f) => f.id === activeFileId && f.isGenerated) ?? null
      : null;

  const sourceGuide = activeFile ? activeFile.studyGuide : currentSubject?.studyGuide;
  const sourceTopics = activeFile ? activeFile.topics : currentSubject?.topics;

  const guideItems: StudyGuideItem[] = currentSubject
    ? sortByPriority(
        sourceGuide && sourceGuide.length > 0
          ? sourceGuide
          : (sourceTopics ?? []).map((topic, index) => ({
              topicId: topic.id,
              order: index + 1,
              title: topic.title,
              priority: topic.priority,
              reason: topic.reason ?? "",
              summary: topic.summary,
              points: topic.points,
              ...(topic.checkQuestions ? { checkQuestions: topic.checkQuestions } : {}),
              estimatedTime: "45 mins",
              tips: "",
            })),
      )
    : [];

  if (!currentSubject || guideItems.length === 0) {
    return (
      <div>
        <PageHeader
          title="Study Guide"
          description="Your priority-ordered study plan generated from your syllabus."
        />
        <EmptySubjectState />
      </div>
    );
  }

  const doneIds = completed[currentSubject.id] ?? [];
  const done = guideItems.filter((item) => doneIds.includes(item.topicId)).length;
  const percent = guideItems.length ? Math.round((done / guideItems.length) * 100) : 0;

  return (
    <div>
      <PageHeader
        title="Study Guide"
        description={
          activeFile
            ? `${currentSubject.name} · Showing ${activeFile.fileName}`
            : `${currentSubject.name}: high-priority topics come first.`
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
      <Card className="mb-6 p-5">
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm font-semibold" data-testid="guide-progress">
            {done} of {guideItems.length} topics completed
          </p>
          <p className="text-sm font-bold text-accent-foreground">{percent}%</p>
        </div>
        <Progress className="mt-3 h-3" value={percent} aria-label="Topics completed" />
      </Card>

      <ol className="space-y-4">
        {guideItems.map((item, i) => {
          const checked = doneIds.includes(item.topicId);
          const celebrating = celebratingIds.has(item.topicId);
          return (
            <li key={item.topicId}>
              <ScrollReveal delay={(i % 4) * 55}>
                <Card
                  className={cn(
                    "p-5 transition-[border-color,background-color,box-shadow] duration-300",
                    checked && "border-success/45 bg-success/[0.04]",
                  )}
                >
                  <div className="flex items-start justify-between gap-3">
                    <h2 className="min-w-0 font-bold leading-snug">
                      <span className="text-muted-foreground">{i + 1}.</span> {item.title}
                    </h2>
                    <div className="flex shrink-0 items-center gap-2">
                      {item.estimatedTime ? (
                        <span className="hidden items-center gap-1 rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground sm:flex">
                          <Clock className="h-3 w-3" /> {item.estimatedTime}
                        </span>
                      ) : null}
                      <PriorityBadge priority={item.priority} />
                    </div>
                  </div>
                  {item.reason ? (
                    <p className="mt-2 text-xs font-medium text-accent-foreground">{item.reason}</p>
                  ) : null}
                  <p className="mt-2 text-sm text-muted-foreground">{item.summary}</p>
                  {item.points.length > 0 ? (
                    <ul className="mt-3 list-disc space-y-1 pl-5 text-sm">
                      {item.points.map((point) => (
                        <li key={point}>{point}</li>
                      ))}
                    </ul>
                  ) : null}
                  {item.tips ? (
                    <p className="mt-3 flex items-start gap-2 rounded-xl bg-accent/65 px-3 py-2 text-xs text-accent-foreground">
                      <Lightbulb className="mt-0.5 h-3.5 w-3.5 shrink-0 text-highlight" />
                      <span>{item.tips}</span>
                    </p>
                  ) : null}

                  <TopicCheckBlock
                    subjectId={currentSubject.id}
                    fileId={activeFile?.id ?? null}
                    topic={item}
                    completed={checked}
                  />

                  <div
                    className="relative mt-4 flex w-fit select-none items-center gap-2 text-sm font-semibold"
                    aria-live="polite"
                  >
                    <CelebrationBurst active={celebrating} />
                    <Checkbox
                      checked={checked}
                      disabled
                      aria-disabled="true"
                      tabIndex={-1}
                      aria-label={`Completed: ${item.title}`}
                      className="pointer-events-none cursor-default disabled:opacity-100"
                    />
                    <span
                      className={cn(
                        "inline-flex items-center gap-1.5",
                        checked ? "animate-gentle-pop font-bold text-success" : "text-muted-foreground",
                      )}
                    >
                      {checked ? (
                        <>
                          Completed
                          <AnimatedTick className="h-4 w-4 text-success" />
                        </>
                      ) : (
                        "Completed (auto-marked when you answer correctly)"
                      )}
                    </span>
                  </div>
                </Card>
              </ScrollReveal>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
