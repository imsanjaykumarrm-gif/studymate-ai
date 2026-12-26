import { Link, createFileRoute } from "@tanstack/react-router";
import { Sparkles } from "lucide-react";
import { useState } from "react";

import { EmptySubjectState } from "@/components/empty-subject";
import { PageHeader } from "@/components/page-header";
import { PriorityBadge } from "@/components/priority-badge";
import { ScrollReveal } from "@/components/study-animations";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useStudy } from "@/context/study-context";
import { pageHead } from "@/lib/seo";
import { sortByPriority, type Priority } from "@/lib/study-data";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_study/topics")({
  head: () =>
    pageHead("Important Topics", "The topics most likely to appear in your exam, tagged by priority."),
  component: TopicsPage,
});

const FILTERS: ("All" | Priority)[] = ["All", "High", "Medium", "Low"];

function TopicsPage() {
  const { currentSubject, activeFileIdBySubject, setActiveFileId } = useStudy();
  const [filter, setFilter] = useState<"All" | Priority>("All");

  const activeFileId = currentSubject ? (activeFileIdBySubject[currentSubject.id] ?? null) : null;
  const activeFile =
    currentSubject && activeFileId
      ? (currentSubject.files ?? []).find((f) => f.id === activeFileId && f.isGenerated) ?? null
      : null;
  const sourceTopics = activeFile ? (activeFile.topics ?? []) : (currentSubject?.topics ?? []);

  if (!currentSubject || sourceTopics.length === 0) {
    return (
      <div>
        <PageHeader
          title="Important Topics"
          description="AI-prioritized topics extracted from your syllabus."
        />
        <EmptySubjectState />
      </div>
    );
  }

  const topics = sortByPriority(sourceTopics).filter(
    (topic) => filter === "All" || topic.priority === filter,
  );

  return (
    <div>
      <PageHeader
        title="Important Topics"
        description={
          activeFile
            ? `${currentSubject.name} · Showing ${activeFile.fileName}`
            : `What to focus on in ${currentSubject.name}, based on your uploaded syllabus.`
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
      <div className="mb-5 flex flex-wrap gap-2" role="group" aria-label="Filter by priority">
        {FILTERS.map((item) => (
          <button
            key={item}
            type="button"
            aria-pressed={filter === item}
            onClick={() => setFilter(item)}
            className={cn(
              "cursor-pointer rounded-full border px-4 py-1.5 text-sm font-semibold transition-[color,background-color,border-color,transform] duration-150 active:scale-[0.97] outline-hidden focus-visible:ring-2 focus-visible:ring-ring",
              filter === item
                ? "border-primary bg-primary text-primary-foreground shadow-sm"
                : "bg-card hover:border-primary/40 hover:bg-accent",
            )}
          >
            {item}
          </button>
        ))}
      </div>

      {topics.length === 0 ? (
        <Card className="p-8 text-center text-sm text-muted-foreground">
          No {filter.toLowerCase()} priority topics in this subject.
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {topics.map((topic, idx) => (
            <ScrollReveal key={topic.id} delay={(idx % 4) * 55}>
              <Card className="study-card-lift flex h-full flex-col p-5 hover:border-primary/50">
                <div className="flex items-start justify-between gap-3">
                  <h2 className="min-w-0 font-bold leading-snug">{topic.title}</h2>
                  <PriorityBadge priority={topic.priority} />
                </div>
                {topic.reason ? (
                  <p className="mt-2 rounded-lg bg-accent/65 px-3 py-1.5 text-xs font-medium text-accent-foreground">
                    Why {topic.priority.toLowerCase()} priority: {topic.reason}
                  </p>
                ) : null}
                <p className="mt-2.5 text-sm text-muted-foreground">{topic.summary}</p>
                {topic.points.length > 0 ? (
                  <ul className="mt-3 flex-1 list-disc space-y-1 pl-5 text-sm">
                    {topic.points.map((point) => (
                      <li key={point}>{point}</li>
                    ))}
                  </ul>
                ) : (
                  <div className="flex-1" />
                )}
                <Button asChild variant="secondary" size="sm" className="group/ai mt-4 self-start">
                  <Link
                    to="/chat"
                    search={{ ask: `Explain ${topic.title} from my syllabus` }}
                    aria-label={`Ask AI about ${topic.title}`}
                  >
                    <Sparkles className="h-4 w-4 text-highlight transition-transform duration-200 group-hover/ai:rotate-12" />{" "}
                    Ask AI
                  </Link>
                </Button>
              </Card>
            </ScrollReveal>
          ))}
        </div>
      )}
    </div>
  );
}
