import { createFileRoute } from "@tanstack/react-router";
import { Clock, Lightbulb } from "lucide-react";

import { EmptySubjectState } from "@/components/empty-subject";
import { PageHeader } from "@/components/page-header";
import { PriorityBadge } from "@/components/priority-badge";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Progress } from "@/components/ui/progress";
import { useStudy } from "@/context/study-context";
import { pageHead } from "@/lib/seo";
import { sortByPriority } from "@/lib/study-data";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_study/study-guide")({
  head: () =>
    pageHead("Study Guide", "Short explanations of every topic, with high-priority topics first."),
  component: StudyGuidePage,
});

function StudyGuidePage() {
  const { currentSubject, completed, toggleCompleted } = useStudy();

  const guideItems = currentSubject
    ? sortByPriority(
        currentSubject.studyGuide && currentSubject.studyGuide.length > 0
          ? currentSubject.studyGuide
          : (currentSubject.topics ?? []).map((topic, index) => ({
              topicId: topic.id,
              order: index + 1,
              title: topic.title,
              priority: topic.priority,
              reason: topic.reason ?? "",
              summary: topic.summary,
              points: topic.points,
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
        description={`${currentSubject.name}: high-priority topics come first.`}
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
          return (
            <li key={item.topicId}>
              <Card className={cn("p-5", checked && "bg-muted/60")}>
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
                  <p className="mt-3 flex items-start gap-2 rounded-xl bg-accent/60 px-3 py-2 text-xs text-accent-foreground">
                    <Lightbulb className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>{item.tips}</span>
                  </p>
                ) : null}
                <label className="mt-4 flex w-fit cursor-pointer items-center gap-2 text-sm font-semibold">
                  <Checkbox
                    checked={checked}
                    onCheckedChange={() => toggleCompleted(currentSubject.id, item.topicId)}
                    aria-label={`Completed: ${item.title}`}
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
