import { createFileRoute } from "@tanstack/react-router";
import { AlertCircle, RefreshCw, Sparkles } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { EmptySubjectState } from "@/components/empty-subject";
import { PageHeader } from "@/components/page-header";
import { PriorityBadge } from "@/components/priority-badge";
import {
  BookReadingLoader,
  EmptyStateIllustration,
} from "@/components/study-animations";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useStudy } from "@/context/study-context";
import { errorMessage, generateFlashcards } from "@/lib/api";
import { pageHead } from "@/lib/seo";
import { sortByPriority, type FlashcardItem, type Subject } from "@/lib/study-data";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_study/flashcards")({
  head: () =>
    pageHead("Flashcards", "Flip AI-generated cards to revise each important topic quickly."),
  component: FlashcardsPage,
});

function Flashcard({ card, index = 0 }: { card: FlashcardItem; index?: number }) {
  const [flipped, setFlipped] = useState(false);
  return (
    <button
      type="button"
      onClick={() => setFlipped((value) => !value)}
      aria-pressed={flipped}
      aria-label={`${card.topicTitle} flashcard, ${flipped ? "showing answer" : "showing question"}`}
      style={{ animationDelay: `${Math.min(index * 55, 340)}ms` }}
      className="study-flip-stage animate-card-rise group h-68 w-full cursor-pointer rounded-2xl text-left outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
    >
      <div
        data-flipped={flipped}
        className="study-flip-inner relative h-full w-full"
      >
        <div className="study-flip-face absolute inset-0 flex flex-col rounded-2xl border bg-card p-5 shadow-card transition-[border-color,box-shadow] duration-200 group-hover:border-primary/50 group-hover:shadow-card-hover">
          <div className="flex items-center justify-between gap-2">
            <PriorityBadge priority={card.priority} />
            <span className="truncate text-xs font-medium text-muted-foreground">
              {card.topicTitle}
            </span>
          </div>
          <p className="mt-auto text-base font-bold leading-snug">{card.front}</p>
          {card.hint ? (
            <p className="mt-2 rounded-lg bg-muted/60 px-2.5 py-1 text-xs text-muted-foreground">
              Hint: {card.hint}
            </p>
          ) : null}
          <p className="mt-auto flex items-center gap-1.5 pt-2 text-xs font-bold text-primary">
            <RefreshCw className="h-3.5 w-3.5 transition-transform duration-300 group-hover:rotate-180" />{" "}
            Tap to flip
          </p>
        </div>
        <div className="study-flip-face study-flip-back bg-gradient-hero text-hero-foreground absolute inset-0 flex flex-col overflow-y-auto rounded-2xl p-5 shadow-card-hover">
          <p className="inline-flex w-fit items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-highlight-soft">
            <span className="h-1.5 w-1.5 rounded-full bg-highlight" aria-hidden="true" />
            Answer
          </p>
          <p className="mt-2.5 text-sm leading-relaxed text-hero-foreground/95 sm:text-[0.95rem]">
            {card.back}
          </p>
          <p className="mt-auto flex items-center gap-1.5 pt-3 text-xs font-bold text-hero-foreground/85">
            <RefreshCw className="h-3.5 w-3.5" /> Tap to see question
          </p>
        </div>
      </div>
    </button>
  );
}

function FlashcardsBoard({
  subject,
  activeFileId,
  fileFlashcards,
  fileTopics,
}: {
  subject: Subject;
  activeFileId: string | null;
  fileFlashcards?: Subject["flashcards"];
  fileTopics?: Subject["topics"];
}) {
  const { updateSubject, updateSubjectFileMaterial } = useStudy();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const cards = sortByPriority(activeFileId ? (fileFlashcards ?? []) : (subject.flashcards ?? []));
  const activeTopics = activeFileId ? (fileTopics ?? []) : (subject.topics ?? []);

  const handleGenerate = async () => {
    setLoading(true);
    setError("");
    try {
      const result = await generateFlashcards({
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
        count: 8,
      });

      if (activeFileId) {
        await updateSubjectFileMaterial(subject.id, activeFileId, {
          flashcards: result.flashcards,
        });
      } else {
        await updateSubject(subject.id, { flashcards: result.flashcards });
      }
      toast.success(`Generated ${result.flashcards.length} flashcards`);
    } catch (err) {
      const msg = errorMessage(err, "Could not generate flashcards. Please try again.");
      setError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <Card className="animate-card-rise flex flex-col items-center justify-center p-10 text-center">
        <BookReadingLoader
          title="Creating flashcards…"
          subtitle={`Building concise revision cards from your ${subject.name} syllabus.`}
        />
      </Card>
    );
  }

  if (cards.length === 0) {
    return (
      <Card className="animate-card-rise flex flex-col items-center justify-center border-dashed border-primary/25 p-8 text-center sm:p-10">
        <EmptyStateIllustration variant="flashcards" />
        <h2 className="mt-4 text-xl font-bold">Generate flashcards for quick revision</h2>
        <p className="mt-1 max-w-md text-sm text-muted-foreground">
          Create interactive flip cards covering key definitions, concepts, and exam questions from{" "}
          {subject.name}.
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
          <Sparkles className="h-4 w-4" /> Generate Flashcards
        </Button>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <Button variant="outline" size="sm" onClick={() => void handleGenerate()}>
          <Sparkles className="h-4 w-4" /> Regenerate flashcards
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
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {cards.map((card, idx) => (
          <Flashcard key={card.id} card={card} index={idx} />
        ))}
      </div>
    </div>
  );
}

function FlashcardsPage() {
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
          title="Flashcards"
          description="Flip cards generated from your syllabus topics."
        />
        <EmptySubjectState />
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title="Flashcards"
        description={
          activeFile
            ? `${currentSubject.name} · Showing ${activeFile.fileName}`
            : `Revision flashcards for ${currentSubject.name}. Tap a card to flip it.`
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
      <FlashcardsBoard
        key={`${currentSubject.id}:${activeFile?.id ?? "all"}`}
        subject={currentSubject}
        activeFileId={activeFile?.id ?? null}
        fileFlashcards={activeFile?.flashcards}
        fileTopics={activeFile?.topics}
      />
    </div>
  );
}
