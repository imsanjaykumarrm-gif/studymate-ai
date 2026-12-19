import { Link, createFileRoute } from "@tanstack/react-router";
import { Sparkles } from "lucide-react";
import { useState } from "react";

import { PageHeader } from "@/components/page-header";
import { PriorityBadge } from "@/components/priority-badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useStudy } from "@/context/study-context";
import { pageHead } from "@/lib/seo";
import { getTopics, sortByPriority, type Priority } from "@/lib/study-data";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_study/topics")({
  head: () =>
    pageHead("Important Topics", "The topics most likely to appear in your exam, tagged by priority."),
  component: TopicsPage,
});

const FILTERS: ("All" | Priority)[] = ["All", "High", "Medium", "Low"];

function TopicsPage() {
  const { currentSubject } = useStudy();
  const [filter, setFilter] = useState<"All" | Priority>("All");
  const topics = sortByPriority(getTopics(currentSubject)).filter(
    (topic) => filter === "All" || topic.priority === filter,
  );

  return (
    <div>
      <PageHeader
        title="Important Topics"
        description={`What to focus on in ${currentSubject.name}.`}
      />
      <div className="mb-5 flex flex-wrap gap-2" role="group" aria-label="Filter by priority">
        {FILTERS.map((item) => (
          <button
            key={item}
            type="button"
            aria-pressed={filter === item}
            onClick={() => setFilter(item)}
            className={cn(
              "rounded-full border px-4 py-1.5 text-sm font-semibold transition-colors outline-hidden focus-visible:ring-2 focus-visible:ring-ring",
              filter === item
                ? "border-primary bg-primary text-primary-foreground"
                : "bg-card hover:bg-accent",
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
          {topics.map((topic) => (
            <Card key={topic.id} className="flex flex-col p-5">
              <div className="flex items-start justify-between gap-3">
                <h2 className="min-w-0 font-bold leading-snug">{topic.title}</h2>
                <PriorityBadge priority={topic.priority} />
              </div>
              <p className="mt-2 text-sm text-muted-foreground">{topic.summary}</p>
              <ul className="mt-3 flex-1 list-disc space-y-1 pl-5 text-sm">
                {topic.points.map((point) => (
                  <li key={point}>{point}</li>
                ))}
              </ul>
              <Button asChild variant="secondary" size="sm" className="mt-4 self-start">
                <Link
                  to="/chat"
                  search={{ ask: `Explain ${topic.title}` }}
                  aria-label={`Ask AI about ${topic.title}`}
                >
                  <Sparkles className="h-4 w-4" /> Ask AI
                </Link>
              </Button>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
