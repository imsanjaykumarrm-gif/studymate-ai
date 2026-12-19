import { createFileRoute } from "@tanstack/react-router";

import { PageHeader } from "@/components/page-header";
import { PriorityBadge } from "@/components/priority-badge";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Progress } from "@/components/ui/progress";
import { useStudy } from "@/context/study-context";
import { pageHead } from "@/lib/seo";
import { getTopics, sortByPriority } from "@/lib/study-data";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_study/study-guide")({
  head: () =>
    pageHead("Study Guide", "Short explanations of every topic, with high-priority topics first."),
  component: StudyGuidePage,
});

function StudyGuidePage() {
  const { currentSubject, completed, toggleCompleted } = useStudy();
  const topics = sortByPriority(getTopics(currentSubject));
  const doneIds = completed[currentSubject.id] ?? [];
  const done = topics.filter((topic) => doneIds.includes(topic.id)).length;
  const percent = topics.length ? Math.round((done / topics.length) * 100) : 0;

  return (
    <div>
      <PageHeader
        title="Study Guide"
        description={`${currentSubject.name}: high-priority topics come first.`}
      />
      <Card className="mb-6 p-5">
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm font-semibold" data-testid="guide-progress">
            {done} of {topics.length} topics completed
          </p>
          <p className="text-sm font-bold text-accent-foreground">{percent}%</p>
        </div>
        <Progress className="mt-3 h-3" value={percent} aria-label="Topics completed" />
      </Card>

      <ol className="space-y-4">
        {topics.map((topic, i) => {
          const checked = doneIds.includes(topic.id);
          return (
            <li key={topic.id}>
              <Card className={cn("p-5", checked && "bg-muted/60")}>
                <div className="flex items-start justify-between gap-3">
                  <h2 className="min-w-0 font-bold leading-snug">
                    <span className="text-muted-foreground">{i + 1}.</span> {topic.title}
                  </h2>
                  <PriorityBadge priority={topic.priority} />
                </div>
                <p className="mt-2 text-sm text-muted-foreground">{topic.summary}</p>
                <ul className="mt-3 list-disc space-y-1 pl-5 text-sm">
                  {topic.points.map((point) => (
                    <li key={point}>{point}</li>
                  ))}
                </ul>
                <label className="mt-4 flex w-fit cursor-pointer items-center gap-2 text-sm font-semibold">
                  <Checkbox
                    checked={checked}
                    onCheckedChange={() => toggleCompleted(currentSubject.id, topic.id)}
                    aria-label={`Completed: ${topic.title}`}
                  />
                  Completed
                </label>
              </Card>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
