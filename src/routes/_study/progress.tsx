import { Link, createFileRoute } from "@tanstack/react-router";
import { Bar, BarChart, CartesianGrid, Line, LineChart, XAxis, YAxis } from "recharts";

import { EmptySubjectState } from "@/components/empty-subject";
import { PageHeader } from "@/components/page-header";
import { PriorityBadge } from "@/components/priority-badge";
import {
  CountUp,
  EmptyStateIllustration,
  usePrefersReducedMotion,
} from "@/components/study-animations";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import { Progress } from "@/components/ui/progress";
import { useStudy } from "@/context/study-context";
import { pageHead } from "@/lib/seo";
import type { QuizAttempt } from "@/lib/study-data";

export const Route = createFileRoute("/_study/progress")({
  head: () =>
    pageHead("Progress", "See topics completed, quiz scores and weak topics to revise next."),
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

function Stat({ label, value, delay = 0 }: { label: string; value: ReactNode; delay?: number }) {
  return (
    <Card
      style={{ animationDelay: `${delay}ms` }}
      className="study-card-lift animate-card-rise p-5"
    >
      <p className="text-sm font-medium text-muted-foreground">{label}</p>
      <p className="mt-1.5 text-3xl font-bold text-foreground">{value}</p>
    </Card>
  );
}

type WeakTopicRow = {
  key: string;
  topicTitle: string;
  correct: number;
  total: number;
  accuracy: number;
};

function computeWeakTopics(attempts: QuizAttempt[]): WeakTopicRow[] {
  const stats = new Map<string, { topicTitle: string; correct: number; total: number }>();

  for (const attempt of attempts) {
    for (const item of attempt.topicResults ?? []) {
      const key = (item.topicId || item.topicTitle).trim().toLowerCase();
      if (!key) continue;
      const existing = stats.get(key) ?? { topicTitle: item.topicTitle, correct: 0, total: 0 };
      existing.correct += item.correct;
      existing.total += item.total;
      stats.set(key, existing);
    }
  }

  return Array.from(stats.entries())
    .map(([key, value]) => ({
      key,
      topicTitle: value.topicTitle,
      correct: value.correct,
      total: value.total,
      accuracy: value.total > 0 ? Math.round((value.correct / value.total) * 100) : 0,
    }))
    .filter((row) => row.accuracy < 70)
    .sort((a, b) => a.accuracy - b.accuracy || b.total - a.total);
}

function ProgressPage() {
  const { subjects, currentSubject, completed, quizAttempts, quizScores } = useStudy();
  const reducedMotion = usePrefersReducedMotion();

  if (!currentSubject) {
    return (
      <div>
        <PageHeader title="Progress" description="Track your completed topics and quiz scores." />
        <EmptySubjectState />
      </div>
    );
  }

  const topicData = subjects.map((subject) => {
    const topics = subject.topics ?? [];
    const total = topics.length;
    const done = topics.filter((topic) => (completed[subject.id] ?? []).includes(topic.id)).length;
    return {
      subject: shortName(subject.name),
      completed: done,
      remaining: Math.max(0, total - done),
    };
  });

  const scores = quizScores[currentSubject.id] ?? [];
  const attempts = quizAttempts[currentSubject.id] ?? [];
  const scoreData = scores.map((score, i) => ({ attempt: `Quiz ${i + 1}`, score }));
  const average = scores.length
    ? Math.round(scores.reduce((sum, score) => sum + score, 0) / scores.length)
    : 0;

  const weakTopics = computeWeakTopics(attempts);

  const currentTopics = currentSubject.topics ?? [];
  const doneIds = completed[currentSubject.id] ?? [];
  const currentDone = currentTopics.filter((topic) => doneIds.includes(topic.id)).length;
  const remainingHigh = currentTopics.filter(
    (topic) => topic.priority === "High" && !doneIds.includes(topic.id),
  );

  return (
    <div>
      <PageHeader title="Progress" description={`How you are doing in ${currentSubject.name}.`} />

      <div className="grid gap-4 sm:grid-cols-3">
        <Stat
          label="Topics completed"
          delay={0}
          value={
            <>
              <CountUp value={currentDone} /> / {currentTopics.length}
            </>
          }
        />
        <Stat
          label="Average quiz score"
          delay={70}
          value={scores.length ? <CountUp value={average} suffix="%" /> : "No quizzes yet"}
        />
        <Stat label="Quizzes taken" delay={140} value={<CountUp value={scores.length} />} />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card style={{ animationDelay: "180ms" }} className="animate-card-rise p-5">
          <h2 className="font-bold">Topics completed</h2>
          <p className="text-sm text-muted-foreground">Across all your subjects</p>
          <ChartContainer config={topicsConfig} className="mt-4 h-64 w-full">
            <BarChart data={topicData} accessibilityLayer>
              <CartesianGrid vertical={false} />
              <XAxis dataKey="subject" tickLine={false} axisLine={false} />
              <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={24} />
              <ChartTooltip content={<ChartTooltipContent />} />
              <ChartLegend content={<ChartLegendContent />} />
              <Bar
                dataKey="completed"
                stackId="a"
                fill="var(--color-completed)"
                radius={[0, 0, 6, 6]}
                isAnimationActive={!reducedMotion}
                animationDuration={700}
              />
              <Bar
                dataKey="remaining"
                stackId="a"
                fill="var(--color-remaining)"
                radius={[6, 6, 0, 0]}
                isAnimationActive={!reducedMotion}
                animationDuration={700}
              />
            </BarChart>
          </ChartContainer>
        </Card>

        <Card style={{ animationDelay: "230ms" }} className="animate-card-rise p-5">
          <h2 className="font-bold">Quiz scores</h2>
          <p className="text-sm text-muted-foreground">Each attempt in {currentSubject.name}</p>
          {scoreData.length === 0 ? (
            <div className="mt-6 flex flex-col items-center text-center">
              <EmptyStateIllustration variant="quiz" />
              <p className="mt-2 text-sm text-muted-foreground">
                Take a quiz to see your scores here.
              </p>
            </div>
          ) : (
            <ChartContainer config={scoreConfig} className="mt-4 h-64 w-full">
              <LineChart
                data={scoreData}
                accessibilityLayer
                margin={{ left: 0, right: 12, top: 8 }}
              >
                <CartesianGrid vertical={false} />
                <XAxis dataKey="attempt" tickLine={false} axisLine={false} />
                <YAxis domain={[0, 100]} tickLine={false} axisLine={false} width={32} />
                <ChartTooltip content={<ChartTooltipContent />} />
                <Line
                  type="monotone"
                  dataKey="score"
                  stroke="var(--color-score)"
                  strokeWidth={3}
                  dot={{ r: 4.5, fill: "var(--chart-4)", stroke: "var(--card)", strokeWidth: 2 }}
                  isAnimationActive={!reducedMotion}
                  animationDuration={800}
                />
              </LineChart>
            </ChartContainer>
          )}
        </Card>

        <Card style={{ animationDelay: "280ms" }} className="animate-card-rise p-5">
          <h2 className="font-bold">Weak topics</h2>
          <p className="text-sm text-muted-foreground">
            Topics below 70% accuracy from your quiz attempts.
          </p>
          {attempts.length === 0 ? (
            <div className="mt-4 space-y-3">
              <p className="text-sm text-muted-foreground">
                Take a quiz in {currentSubject.name} to identify which topics need extra practice.
              </p>
              <Button asChild size="sm" variant="secondary">
                <Link to="/quiz">Take a quiz</Link>
              </Button>
            </div>
          ) : weakTopics.length === 0 ? (
            <p className="mt-4 text-sm text-muted-foreground">
              Great job! You have scored 70% or higher on every quizzed topic in{" "}
              {currentSubject.name}.
            </p>
          ) : (
            <ul className="mt-4 space-y-3">
              {weakTopics.map((topic) => (
                <li key={topic.key} className="rounded-xl border bg-card px-4 py-3 text-sm">
                  <div className="flex items-center justify-between gap-3">
                    <span className="min-w-0 truncate font-semibold">{topic.topicTitle}</span>
                    <span className="shrink-0 text-xs font-bold text-destructive">
                      {topic.accuracy}% ({topic.correct}/{topic.total})
                    </span>
                  </div>
                  <Progress
                    className="mt-2 h-2"
                    value={topic.accuracy}
                    aria-label={`${topic.topicTitle} quiz accuracy`}
                  />
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card style={{ animationDelay: "330ms" }} className="animate-card-rise p-5">
          <h2 className="font-bold">High-priority topics to finish</h2>
          <p className="text-sm text-muted-foreground">Focus on these next for maximum marks.</p>
          {remainingHigh.length === 0 ? (
            <p className="mt-4 text-sm text-muted-foreground">
              All high-priority topics in {currentSubject.name} are marked complete!
            </p>
          ) : (
            <ul className="mt-4 space-y-3">
              {remainingHigh.map((topic) => (
                <li
                  key={topic.id}
                  className="flex items-center justify-between gap-3 rounded-xl border bg-card px-4 py-3 text-sm"
                >
                  <span className="min-w-0 truncate font-semibold">{topic.title}</span>
                  <PriorityBadge priority={topic.priority} />
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
