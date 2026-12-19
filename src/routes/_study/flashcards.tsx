import { createFileRoute } from "@tanstack/react-router";
import { RefreshCw } from "lucide-react";
import { useState } from "react";

import { PageHeader } from "@/components/page-header";
import { PriorityBadge } from "@/components/priority-badge";
import { useStudy } from "@/context/study-context";
import { pageHead } from "@/lib/seo";
import { getTopics, sortByPriority, type Topic } from "@/lib/study-data";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_study/flashcards")({
  head: () => pageHead("Flashcards", "Flip cards to revise each important topic quickly."),
  component: FlashcardsPage,
});

function Flashcard({ topic }: { topic: Topic }) {
  const [flipped, setFlipped] = useState(false);
  return (
    <button
      type="button"
      onClick={() => setFlipped((value) => !value)}
      aria-pressed={flipped}
      aria-label={`${topic.title} flashcard, ${flipped ? "showing answer" : "showing question"}`}
      className="group h-64 w-full rounded-2xl text-left outline-hidden perspective-distant focus-visible:ring-2 focus-visible:ring-ring"
    >
      <div
        className={cn(
          "relative h-full w-full transition-transform duration-500 transform-3d motion-reduce:transition-none",
          flipped && "rotate-y-180",
        )}
      >
        <div className="absolute inset-0 flex flex-col rounded-2xl border bg-card p-5 shadow-card backface-hidden">
          <PriorityBadge priority={topic.priority} className="self-start" />
          <p className="mt-auto text-xl font-bold leading-snug">{topic.title}</p>
          <p className="mt-2 text-sm text-muted-foreground">{topic.question}</p>
          <p className="mt-auto flex items-center gap-1.5 text-xs font-semibold text-accent-foreground">
            <RefreshCw className="h-3.5 w-3.5" /> Tap to flip
          </p>
        </div>
        <div className="absolute inset-0 flex flex-col overflow-y-auto rounded-2xl bg-gradient-primary p-5 text-primary-foreground shadow-card backface-hidden rotate-y-180">
          <p className="text-xs font-semibold uppercase tracking-wide opacity-80">Answer</p>
          <p className="mt-1 font-bold">{topic.options[topic.answer]}</p>
          <p className="mt-3 text-sm leading-relaxed opacity-95">{topic.summary}</p>
        </div>
      </div>
    </button>
  );
}

function FlashcardsPage() {
  const { currentSubject } = useStudy();
  const topics = sortByPriority(getTopics(currentSubject));
  return (
    <div>
      <PageHeader
        title="Flashcards"
        description={`One card for each important topic in ${currentSubject.name}. Tap a card to flip it.`}
      />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {topics.map((topic) => (
          <Flashcard key={topic.id} topic={topic} />
        ))}
      </div>
    </div>
  );
}
