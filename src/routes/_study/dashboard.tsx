import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import {
  AlertCircle,
  CalendarClock,
  CheckCircle2,
  FileCheck2,
  FileUp,
  Loader2,
  Sparkles,
  Trash2,
} from "lucide-react";
import { useEffect, useState, type ChangeEvent } from "react";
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
import { analyzeSyllabus, checkHealth, errorMessage, uploadPdf } from "@/lib/api";
import { pageHead } from "@/lib/seo";
import { BOARDS, CLASSES, COURSES, DEGREES, subjectMeta } from "@/lib/study-data";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_study/dashboard")({
  head: () =>
    pageHead("Dashboard", "Add a subject, upload your syllabus and generate study material."),
  component: DashboardPage,
});

const MAX_FILE_BYTES = 10 * 1024 * 1024;
const GENERATE_STEPS = [
  "Reading your syllabus...",
  "Finding important topics...",
  "Building your study guide...",
  "Preparing expected questions...",
  "Almost done organizing your notes...",
];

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
  const navigate = useNavigate();
  const {
    profile,
    subjects,
    currentSubject,
    setCurrentSubjectId,
    addSubject,
    deleteSubject,
    completed,
  } = useStudy();
  const school = profile.kind === "school";

  const [name, setName] = useState("");
  const [course, setCourse] = useState("CSE");
  const [degree, setDegree] = useState("BE");
  const [klass, setKlass] = useState("Class 10");
  const [board, setBoard] = useState("CBSE");
  const [examInDays, setExamInDays] = useState("30");

  const [uploadedFile, setUploadedFile] = useState<{
    id: string;
    fileName: string;
    text: string;
    pageCount: number;
    charCount: number;
  } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const [error, setError] = useState("");
  const [generating, setGenerating] = useState(false);
  const [progressStep, setProgressStep] = useState(0);
  const [ready, setReady] = useState<string | null>(null);
  const [aiStatus, setAiStatus] = useState<{ checked: boolean; configured: boolean }>({
    checked: false,
    configured: true,
  });

  useEffect(() => {
    if (!generating) {
      setProgressStep(0);
      return;
    }
    const timer = window.setInterval(() => {
      setProgressStep((prev) => (prev < GENERATE_STEPS.length - 1 ? prev + 1 : prev));
    }, 4000);
    return () => {
      window.clearInterval(timer);
    };
  }, [generating]);

  useEffect(() => {
    let active = true;
    checkHealth()
      .then((res) => {
        if (active && typeof res.aiConfigured === "boolean") {
          setAiStatus({ checked: true, configured: res.aiConfigured });
        }
      })
      .catch(() => {
        if (active) setAiStatus({ checked: false, configured: true });
      });
    return () => {
      active = false;
    };
  }, []);

  const onFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    setUploadError("");
    setError("");
    setReady(null);

    if (!file.name.toLowerCase().endsWith(".pdf")) {
      setUploadedFile(null);
      setUploadError("Only PDF files (.pdf) are supported.");
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setUploadedFile(null);
      setUploadError("File is too large. Please choose a PDF smaller than 10 MB.");
      return;
    }

    setUploading(true);
    try {
      const result = await uploadPdf(file);
      setUploadedFile({
        id: result.id,
        fileName: result.fileName,
        text: result.text,
        pageCount: result.pageCount,
        charCount: result.charCount,
      });
      toast.success(`Extracted text from ${result.fileName}`);
    } catch (err) {
      setUploadedFile(null);
      const msg = errorMessage(err, "Could not read this PDF. Please try another file.");
      setUploadError(msg);
      toast.error(msg);
    } finally {
      setUploading(false);
    }
  };

  const onGenerate = async () => {
    const trimmed = name.trim();
    if (!trimmed) {
      setError("Enter a subject name first.");
      return;
    }
    if (!uploadedFile) {
      setError("Please upload a syllabus PDF with readable text first.");
      return;
    }

    const trimmedDays = examInDays.trim();
    const daysParsed = Number(trimmedDays);
    if (trimmedDays === "" || !Number.isInteger(daysParsed) || daysParsed < 1 || daysParsed > 365) {
      setError("Enter the number of days until your exam (1 to 365).");
      return;
    }
    const safeDays = daysParsed;

    setError("");
    setReady(null);
    setGenerating(true);

    try {
      const result = await analyzeSyllabus({
        syllabusText: uploadedFile.text,
        subject: trimmed,
        kind: profile.kind,
        course: school ? "" : course,
        degree: school ? "" : degree,
        klass: school ? klass : "",
        board: school ? board : "",
      });

      await addSubject({
        name: trimmed,
        kind: profile.kind,
        course: school ? "" : course,
        degree: school ? "" : degree,
        klass: school ? klass : "",
        board: school ? board : "",
        examInDays: safeDays,
        fileName: uploadedFile.fileName,
        syllabusId: uploadedFile.id,
        syllabusText: uploadedFile.text,
        topics: result.topics,
        studyGuide: result.studyGuide,
        expectedQuestions: result.expectedQuestions,
        isGenerated: true,
      });

      setReady(trimmed);
      setName("");
      setUploadedFile(null);
      toast.success(`Study material ready for ${trimmed}`);
    } catch (err) {
      const msg = errorMessage(err, "Failed to generate study material. Please try again.");
      setError(msg);
      toast.error(msg);
    } finally {
      setGenerating(false);
    }
  };

  const currentTopics = currentSubject?.topics ?? [];
  const currentDone = currentSubject
    ? currentTopics.filter((topic) => (completed[currentSubject.id] ?? []).includes(topic.id))
        .length
    : 0;

  return (
    <div>
      <PageHeader
        title={`Hello, ${profile.name.split(" ")[0] ?? profile.name}`}
        description="Add a subject and upload its syllabus PDF to generate AI-powered study material."
      />

      {aiStatus.checked && !aiStatus.configured ? (
        <div
          role="alert"
          className="mb-6 flex items-start gap-3 rounded-2xl border border-warning/40 bg-warning/10 p-4 text-sm"
        >
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-warning" />
          <div>
            <p className="font-semibold">Gemini API key not configured yet</p>
            <p className="mt-0.5 text-muted-foreground">
              Copy <code>.env.example</code> to <code>.env</code>, add your{" "}
              <code>GEMINI_API_KEY</code>, and restart <code>npm run dev</code> to enable AI
              analysis, chat, quizzes, and flashcards. PDF upload still works right now.
            </p>
          </div>
        </div>
      ) : null}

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
            </div>
            {school ? (
              <>
                <Picker
                  id="klass"
                  label="Class"
                  value={klass}
                  onChange={setKlass}
                  options={CLASSES}
                />
                <Picker
                  id="board"
                  label="Board"
                  value={board}
                  onChange={setBoard}
                  options={BOARDS}
                />
              </>
            ) : (
              <>
                <Picker
                  id="course"
                  label="Course"
                  value={course}
                  onChange={setCourse}
                  options={COURSES}
                />
                <Picker
                  id="degree"
                  label="Degree"
                  value={degree}
                  onChange={setDegree}
                  options={DEGREES}
                />
              </>
            )}
            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="exam-days">Days until exam</Label>
              <Input
                id="exam-days"
                type="number"
                min={1}
                max={365}
                value={examInDays}
                onChange={(event) => {
                  setExamInDays(event.target.value);
                  setError("");
                }}
                className="sm:max-w-44"
              />
            </div>
          </div>

          <label
            htmlFor="syllabus-file"
            className={cn(
              "mt-4 flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-input bg-muted/50 px-4 py-8 text-center transition-colors hover:border-primary hover:bg-accent",
              uploadedFile && "border-success/60 bg-success/5",
              uploadError && "border-destructive/60 bg-destructive/5",
            )}
          >
            <span
              className={cn(
                "flex h-11 w-11 items-center justify-center rounded-full bg-accent text-accent-foreground",
                uploadedFile && "bg-success/15 text-success",
                uploadError && "bg-destructive/15 text-destructive",
              )}
            >
              {uploading ? (
                <Loader2 className="h-5 w-5 animate-spin" />
              ) : uploadedFile ? (
                <FileCheck2 className="h-5 w-5" />
              ) : (
                <FileUp className="h-5 w-5" />
              )}
            </span>
            <span className="text-sm font-semibold">
              {uploading
                ? "Reading PDF…"
                : uploadedFile
                  ? uploadedFile.fileName
                  : "Upload Syllabus / PDF"}
            </span>
            <span className="text-xs text-muted-foreground">
              {uploading
                ? "Extracting readable text from your syllabus"
                : uploadedFile
                  ? `${uploadedFile.pageCount} page${uploadedFile.pageCount === 1 ? "" : "s"} · ${uploadedFile.charCount.toLocaleString()} characters extracted · Tap to replace`
                  : "PDF only, max 10 MB"}
            </span>
            <input
              id="syllabus-file"
              type="file"
              accept=".pdf,application/pdf"
              disabled={uploading || generating}
              className="sr-only"
              onChange={(event) => {
                void onFileChange(event);
              }}
            />
          </label>

          {uploadError ? (
            <p
              role="alert"
              className="mt-3 flex items-start gap-2 rounded-xl bg-destructive/10 px-3 py-2 text-sm font-medium text-destructive"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{uploadError}</span>
            </p>
          ) : null}

          {error ? (
            <p
              role="alert"
              className="mt-3 flex items-start gap-2 rounded-xl bg-destructive/10 px-3 py-2 text-sm font-medium text-destructive"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </p>
          ) : null}

          <Button
            onClick={() => {
              void onGenerate();
            }}
            disabled={generating || uploading}
            className="mt-5 h-11 w-full text-base font-semibold sm:w-auto sm:px-8"
          >
            {generating ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Sparkles className="h-4 w-4" />
            )}
            {generating ? GENERATE_STEPS[progressStep] : "Generate Study Material"}
          </Button>
          {generating && uploadedFile && uploadedFile.charCount > 12000 ? (
            <p className="mt-2 text-xs text-muted-foreground">
              Large syllabus detected — we&apos;re reading every section so nothing important is
              missed.
            </p>
          ) : null}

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
                  <Link to="/papers">Expected Questions</Link>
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
              {currentSubject ? currentSubject.examInDays : "--"}
            </p>
            <p className="mt-2 text-sm font-medium opacity-90">
              {currentSubject
                ? currentSubject.examInDays === 0
                  ? `your ${currentSubject.name} exam is today!`
                  : `day${currentSubject.examInDays === 1 ? "" : "s"} until your ${currentSubject.name} exam`
                : "Upload a syllabus to start tracking your exam"}
            </p>
          </div>
          <Card className="p-5">
            <p className="text-sm font-semibold">Study guide progress</p>
            <p className="mt-1 text-xs text-muted-foreground">
              {currentSubject
                ? `${currentDone} of ${currentTopics.length} topics completed`
                : "No active subject yet"}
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
      {subjects.length === 0 ? (
        <Card className="p-8 text-center text-sm text-muted-foreground">
          You haven&apos;t added any subjects yet. Upload a syllabus PDF above to generate your
          first study plan.
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {subjects.map((subject) => {
            const topics = subject.topics ?? [];
            const total = topics.length;
            const done = topics.filter((topic) =>
              (completed[subject.id] ?? []).includes(topic.id),
            ).length;
            const active = subject.id === currentSubject?.id;
            return (
              <div
                key={subject.id}
                className={cn(
                  "flex flex-col rounded-2xl border bg-card p-5 text-left shadow-card transition-colors",
                  active && "border-primary ring-1 ring-primary",
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setCurrentSubjectId(subject.id);
                      void navigate({ to: "/topics" });
                    }}
                    className="min-w-0 flex-1 text-left outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <p className="truncate font-bold leading-snug">{subject.name}</p>
                    <p className="mt-1 text-sm text-muted-foreground">{subjectMeta(subject)}</p>
                  </button>
                  <div className="flex shrink-0 items-center gap-1.5">
                    {active ? (
                      <span className="rounded-full bg-accent px-2 py-0.5 text-xs font-semibold text-accent-foreground">
                        Current
                      </span>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => {
                        void deleteSubject(subject.id)
                          .then(() => toast.success(`Removed ${subject.name}`))
                          .catch((err) =>
                            toast.error(errorMessage(err, `Could not remove ${subject.name}.`)),
                          );
                      }}
                      aria-label={`Remove ${subject.name}`}
                      className="rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
                <Progress
                  className="mt-4"
                  value={total ? (done / total) * 100 : 0}
                  aria-label={`${subject.name} progress`}
                />
                <p className="mt-2 text-xs text-muted-foreground">
                  {done} of {total} topics done ·{" "}
                  {subject.examInDays === 0
                    ? "exam today"
                    : `exam in ${subject.examInDays} day${subject.examInDays === 1 ? "" : "s"}`}
                </p>
                {subject.fileName ? (
                  <p className="mt-1 truncate text-xs text-muted-foreground">{subject.fileName}</p>
                ) : null}
                <div className="mt-3 flex flex-wrap gap-1.5">
                  <Button
                    size="sm"
                    variant="secondary"
                    className="h-7 px-2.5 text-xs"
                    onClick={() => {
                      setCurrentSubjectId(subject.id);
                      void navigate({ to: "/topics" });
                    }}
                  >
                    Open
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-7 px-2.5 text-xs"
                    onClick={() => {
                      setCurrentSubjectId(subject.id);
                      void navigate({ to: "/study-guide" });
                    }}
                  >
                    Guide
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-7 px-2.5 text-xs"
                    onClick={() => {
                      setCurrentSubjectId(subject.id);
                      void navigate({ to: "/quiz" });
                    }}
                  >
                    Quiz
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-7 px-2.5 text-xs"
                    onClick={() => {
                      setCurrentSubjectId(subject.id);
                      void navigate({ to: "/chat" });
                    }}
                  >
                    Chat
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
