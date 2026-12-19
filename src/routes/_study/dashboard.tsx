import { Link, createFileRoute } from "@tanstack/react-router";
import { CalendarClock, CheckCircle2, FileUp, Loader2, Sparkles } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useStudy } from "@/context/study-context";
import { pageHead } from "@/lib/seo";
import { BOARDS, CLASSES, COURSES, DEGREES, getTopics, subjectMeta } from "@/lib/study-data";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_study/dashboard")({
  head: () =>
    pageHead("Dashboard", "Add a subject, upload your syllabus and generate study material."),
  component: DashboardPage,
});

function Picker({
  id,
  label,
  value,
  onChange,
  options,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: string[];
}) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger id={id}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => (
            <SelectItem key={option} value={option}>
              {option}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

function DashboardPage() {
  const { profile, subjects, currentSubject, setCurrentSubjectId, addSubject, completed } =
    useStudy();
  const school = profile.kind === "school";

  const [name, setName] = useState("");
  const [course, setCourse] = useState("CSE");
  const [degree, setDegree] = useState("BE");
  const [klass, setKlass] = useState("Class 10");
  const [board, setBoard] = useState("CBSE");
  const [fileName, setFileName] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [ready, setReady] = useState<string | null>(null);

  const onGenerate = () => {
    const trimmed = name.trim();
    if (!trimmed) {
      setError("Enter a subject name first.");
      return;
    }
    setLoading(true);
    setReady(null);
    window.setTimeout(() => {
      addSubject({
        id: `sub-${Date.now()}`,
        name: trimmed,
        kind: profile.kind,
        course: school ? "" : course,
        degree: school ? "" : degree,
        klass: school ? klass : "",
        board: school ? board : "",
        examInDays: 30,
        fileName,
      });
      setLoading(false);
      setReady(trimmed);
      setName("");
      setFileName(null);
      toast.success(`Study material ready for ${trimmed}`);
    }, 1200);
  };

  const currentTopics = getTopics(currentSubject);
  const currentDone = (completed[currentSubject.id] ?? []).length;

  return (
    <div>
      <PageHeader
        title={`Hello, ${profile.name.split(" ")[0] ?? profile.name}`}
        description="Add a subject and upload its syllabus to get your study material."
      />

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="p-5 sm:p-6 lg:col-span-2">
          <h2 className="text-lg font-bold">New study material</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="subject-name">Subject Name</Label>
              <Input
                id="subject-name"
                placeholder={school ? "e.g. Physics" : "e.g. Data Structures and Algorithms"}
                value={name}
                onChange={(event) => {
                  setName(event.target.value);
                  setError("");
                }}
              />
              {error ? (
                <p role="alert" className="text-sm font-medium text-destructive">
                  {error}
                </p>
              ) : null}
            </div>
            {school ? (
              <>
                <Picker id="klass" label="Class" value={klass} onChange={setKlass} options={CLASSES} />
                <Picker id="board" label="Board" value={board} onChange={setBoard} options={BOARDS} />
              </>
            ) : (
              <>
                <Picker id="course" label="Course" value={course} onChange={setCourse} options={COURSES} />
                <Picker id="degree" label="Degree" value={degree} onChange={setDegree} options={DEGREES} />
              </>
            )}
          </div>

          <label
            htmlFor="syllabus-file"
            className="mt-4 flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-input bg-muted/50 px-4 py-8 text-center transition-colors hover:border-primary hover:bg-accent"
          >
            <span className="flex h-11 w-11 items-center justify-center rounded-full bg-accent text-accent-foreground">
              <FileUp className="h-5 w-5" />
            </span>
            <span className="text-sm font-semibold">
              {fileName ?? "Upload Syllabus / PDF"}
            </span>
            <span className="text-xs text-muted-foreground">
              {fileName ? "Tap to choose a different file" : "Tap to choose a PDF from your device"}
            </span>
            <input
              id="syllabus-file"
              type="file"
              accept=".pdf,application/pdf"
              className="sr-only"
              onChange={(event) => setFileName(event.target.files?.[0]?.name ?? null)}
            />
          </label>

          <Button
            onClick={onGenerate}
            disabled={loading}
            className="mt-5 h-11 w-full text-base font-semibold sm:w-auto sm:px-8"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
            {loading ? "Generating…" : "Generate Study Material"}
          </Button>

          {ready ? (
            <div className="mt-5 rounded-2xl bg-success/10 p-4">
              <p className="flex items-center gap-2 text-sm font-semibold text-success">
                <CheckCircle2 className="h-4 w-4 shrink-0" /> Study material ready for {ready}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button asChild size="sm" variant="secondary">
                  <Link to="/topics">Important Topics</Link>
                </Button>
                <Button asChild size="sm" variant="secondary">
                  <Link to="/study-guide">Study Guide</Link>
                </Button>
                <Button asChild size="sm" variant="secondary">
                  <Link to="/quiz">Quiz</Link>
                </Button>
              </div>
            </div>
          ) : null}
        </Card>

        <div className="flex flex-col gap-6">
          <div className="rounded-2xl bg-gradient-primary p-6 text-primary-foreground shadow-card">
            <p className="flex items-center gap-2 text-sm font-semibold opacity-90">
              <CalendarClock className="h-4 w-4" /> Exam countdown
            </p>
            <p className="mt-4 text-6xl font-extrabold leading-none" data-testid="exam-days">
              {currentSubject.examInDays}
            </p>
            <p className="mt-2 text-sm font-medium opacity-90">
              days until your {currentSubject.name} exam
            </p>
          </div>
          <Card className="p-5">
            <p className="text-sm font-semibold">Study guide progress</p>
            <p className="mt-1 text-xs text-muted-foreground">
              {currentDone} of {currentTopics.length} topics completed
            </p>
            <Progress
              className="mt-3"
              aria-label="Study guide progress"
              value={currentTopics.length ? (currentDone / currentTopics.length) * 100 : 0}
            />
            <Button asChild variant="link" className="mt-2 h-auto p-0 text-accent-foreground">
              <Link to="/study-guide">Continue studying</Link>
            </Button>
          </Card>
        </div>
      </div>

      <h2 className="mb-3 mt-8 text-lg font-bold">My Subjects</h2>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {subjects.map((subject) => {
          const total = getTopics(subject).length;
          const done = (completed[subject.id] ?? []).length;
          const active = subject.id === currentSubject.id;
          return (
            <button
              key={subject.id}
              type="button"
              onClick={() => setCurrentSubjectId(subject.id)}
              aria-pressed={active}
              className={cn(
                "rounded-2xl border bg-card p-5 text-left shadow-card transition-colors outline-hidden hover:border-primary focus-visible:ring-2 focus-visible:ring-ring",
                active && "border-primary ring-1 ring-primary",
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <p className="min-w-0 font-bold leading-snug">{subject.name}</p>
                {active ? (
                  <span className="shrink-0 rounded-full bg-accent px-2 py-0.5 text-xs font-semibold text-accent-foreground">
                    Current
                  </span>
                ) : null}
              </div>
              <p className="mt-1 text-sm text-muted-foreground">{subjectMeta(subject)}</p>
              <Progress className="mt-4" value={total ? (done / total) * 100 : 0} aria-label={`${subject.name} progress`} />
              <p className="mt-2 text-xs text-muted-foreground">
                {done} of {total} topics done · exam in {subject.examInDays} days
              </p>
            </button>
          );
        })}
      </div>
    </div>
  );
}
