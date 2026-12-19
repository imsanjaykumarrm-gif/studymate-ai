import { createFileRoute } from "@tanstack/react-router";
import { Bar, BarChart, CartesianGrid, Line, LineChart, XAxis, YAxis } from "recharts";

import { PageHeader } from "@/components/page-header";
import { PriorityBadge } from "@/components/priority-badge";
import { Card } from "@/components/ui/card";
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import { useStudy } from "@/context/study-context";
import { pageHead } from "@/lib/seo";
import { getTopics } from "@/lib/study-data";

export const Route = createFileRoute("/_study/progress")({
  head: () => pageHead("Progress", "See topics completed, quiz scores and the topics that need more work."),
  component: ProgressPage,
});

const topicsConfig = {
  completed: { label: "Completed", color: "var(--chart-1)" },
  remaining: { label: "Remaining", color: "var(--chart-3)" },
} satisfies ChartConfig;

const scoreConfig = {
  score: { label: "Score %", color: "var(--chart-1)" },
} satisfies ChartConfig;

function shortName(name: string) {
  const words = name.split(/\s+/).filter((word) => word.toLowerCase() !== "and");
  return words.length > 1 ? words.map((word) => word.charAt(0).toUpperCase()).join("") : name;
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <Card className="p-5">
      <p className="text-sm font-medium text-muted-foreground">{label}</p>
      <p className="mt-1 text-3xl font-extrabold">{value}</p>
    </Card>
  );
}

function ProgressPage() {
  const { subjects, currentSubject, completed, quizScores } = useStudy();

  const topicData = subjects.map((subject) => {
    const total = getTopics(subject).length;
    const done = (completed[subject.id] ?? []).length;
    return { subject: shortName(subject.name), completed: done, remaining: total - done };
  });

  const scores = quizScores[currentSubject.id] ?? [];
  const scoreData = scores.map((score, i) => ({ attempt: `Quiz ${i + 1}`, score }));
  const average = scores.length
    ? Math.round(scores.reduce((sum, score) => sum + score, 0) / scores.length)
    : 0;

  const currentTopics = getTopics(currentSubject);
  const currentDone = (completed[currentSubject.id] ?? []).length;
  const weak = [...currentTopics].sort((a, b) => a.mastery - b.mastery).slice(0, 5);

  return (
    <div>
      <PageHeader title="Progress" description={`How you are doing in ${currentSubject.name}.`} />

      <div className="grid gap-4 sm:grid-cols-3">
        <Stat label="Topics completed" value={`${currentDone} / ${currentTopics.length}`} />
        <Stat label="Average quiz score" value={scores.length ? `${average}%` : "No quizzes yet"} />
        <Stat label="Quizzes taken" value={String(scores.length)} />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card className="p-5">
          <h2 className="font-bold">Topics completed</h2>
          <p className="text-sm text-muted-foreground">Across all your subjects</p>
          <ChartContainer config={topicsConfig} className="mt-4 h-64 w-full">
            <BarChart data={topicData} accessibilityLayer>
              <CartesianGrid vertical={false} />
              <XAxis dataKey="subject" tickLine={false} axisLine={false} />
              <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={24} />
              <ChartTooltip content={<ChartTooltipContent />} />
              <ChartLegend content={<ChartLegendContent />} />
              <Bar dataKey="completed" stackId="a" fill="var(--color-completed)" radius={[0, 0, 6, 6]} />
              <Bar dataKey="remaining" stackId="a" fill="var(--color-remaining)" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ChartContainer>
        </Card>

        <Card className="p-5">
          <h2 className="font-bold">Quiz scores</h2>
          <p className="text-sm text-muted-foreground">Each attempt in {currentSubject.name}</p>
          {scoreData.length === 0 ? (
            <p className="mt-10 text-center text-sm text-muted-foreground">
              Take a quiz to see your scores here.
            </p>
          ) : (
            <ChartContainer config={scoreConfig} className="mt-4 h-64 w-full">
              <LineChart data={scoreData} accessibilityLayer margin={{ left: 0, right: 12, top: 8 }}>
                <CartesianGrid vertical={false} />
                <XAxis dataKey="attempt" tickLine={false} axisLine={false} />
                <YAxis domain={[0, 100]} tickLine={false} axisLine={false} width={32} />
                <ChartTooltip content={<ChartTooltipContent />} />
                <Line
                  type="monotone"
                  dataKey="score"
                  stroke="var(--color-score)"
                  strokeWidth={3}
                  dot={{ r: 4, fill: "var(--color-score)" }}
                />
              </LineChart>
            </ChartContainer>
          )}
        </Card>

        <Card className="p-5 lg:col-span-2">
          <h2 className="font-bold">Weak topics</h2>
          <p className="text-sm text-muted-foreground">Lowest scores first. Revise these next.</p>
          <ul className="mt-4 space-y-4">
            {weak.map((topic) => (
              <li key={topic.id}>
                <div className="flex items-center justify-between gap-3 text-sm">
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="truncate font-semibold">{topic.title}</span>
                    <PriorityBadge priority={topic.priority} />
                  </span>
                  <span className="shrink-0 font-bold">{topic.mastery}%</span>
                </div>
                <div
                  className="mt-2 h-3 overflow-hidden rounded-full bg-muted"
                  role="img"
                  aria-label={`${topic.title}: ${topic.mastery}% mastered`}
                >
                  <div
                    className="h-full rounded-full bg-gradient-primary"
                    style={{ width: `${topic.mastery}%` }}
                  />
                </div>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}
