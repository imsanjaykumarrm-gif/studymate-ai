import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { AlertCircle, ArrowRight, Loader2, Plus, Trash2 } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";

import { PageHeader } from "@/components/page-header";
import { AnimatedBookIcon, EmptyStateIllustration } from "@/components/study-animations";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { useStudy } from "@/context/study-context";
import { checkHealth, errorMessage } from "@/lib/api";
import { pageHead } from "@/lib/seo";
import type { Subject } from "@/lib/study-data";

export const Route = createFileRoute("/_study/dashboard")({
  head: () => pageHead("Dashboard", "View your subjects, track progress, and add new subjects."),
  component: DashboardPage,
});

function DashboardPage() {
  const navigate = useNavigate();
  const {
    profile,
    subjects,
    setCurrentSubjectId,
    addSubject,
    deleteSubject,
    completed,
  } = useStudy();

  const [newSubjectName, setNewSubjectName] = useState("");
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");
  const [subjectToDelete, setSubjectToDelete] = useState<Subject | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [aiStatus, setAiStatus] = useState<{ checked: boolean; configured: boolean }>({
    checked: false,
    configured: true,
  });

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

  const profileSummary = profile.isStudent
    ? profile.kind === "school"
      ? [profile.klass, profile.board].filter(Boolean).join(" · ")
      : [profile.degree, profile.course].filter(Boolean).join(" · ")
    : "";

  const handleAddSubject = async (event: FormEvent) => {
    event.preventDefault();
    const trimmed = newSubjectName.trim();
    if (!trimmed) {
      setError("Please enter a subject name.");
      return;
    }

    setError("");
    setCreating(true);
    try {
      const created = await addSubject({
        name: trimmed,
        kind: profile.kind,
        degree: profile.kind === "college" ? profile.degree : "",
        course: profile.kind === "college" ? profile.course : "",
        klass: profile.kind === "school" ? profile.klass : "",
        board: profile.kind === "school" ? profile.board : "",
        examInDays: 30,
        fileName: null,
        syllabusText: "",
        topics: [],
        studyGuide: [],
        expectedQuestions: [],
        quiz: [],
        flashcards: [],
        isGenerated: false,
      });

      setNewSubjectName("");
      toast.success(`Added ${created.name}`);
      void navigate({ to: "/subjects/$subjectId", params: { subjectId: created.id } });
    } catch (err) {
      const msg = errorMessage(err, "Could not add subject. Please try again.");
      setError(msg);
      toast.error(msg);
    } finally {
      setCreating(false);
    }
  };

  const confirmDelete = async () => {
    if (!subjectToDelete) return;
    setDeleting(true);
    try {
      await deleteSubject(subjectToDelete.id);
      toast.success(`Deleted ${subjectToDelete.name}`);
      setSubjectToDelete(null);
    } catch (err) {
      toast.error(errorMessage(err, `Could not delete ${subjectToDelete.name}.`));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div>
      <PageHeader
        title={`Hello, ${profile.name.split(" ")[0] ?? profile.name}`}
        description={
          profileSummary
            ? `${profileSummary} · Select a subject to study or add a new one.`
            : "Select a subject to study or add a new one."
        }
        accentBar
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
              Add your <code>GEMINI_API_KEY</code> environment variable (in <code>.env</code> locally
              or in your hosting dashboard) and restart the server to enable AI analysis, chat,
              quizzes, and flashcards. PDF upload still works right now.
            </p>
          </div>
        </div>
      ) : null}

      {subjects.length === 0 ? (
        <div className="flex justify-center py-6 sm:py-10">
          <Card className="animate-card-rise w-full max-w-md border-2 border-dashed border-primary/30 bg-card p-6 shadow-card sm:p-8">
            <EmptyStateIllustration variant="book" className="mb-3" />
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-sm">
                <Plus className="h-5 w-5" />
              </div>
              <h2 className="text-xl font-bold tracking-tight">Add Subject</h2>
            </div>
            <p className="mt-2 text-sm text-muted-foreground">
              Enter your first subject name to start uploading your syllabus, notes, or textbook.
            </p>

            <form onSubmit={(event) => void handleAddSubject(event)} className="mt-6 space-y-4">
              <div className="space-y-2">
                <Label htmlFor="new-subject-name">Subject Name</Label>
                <Input
                  id="new-subject-name"
                  placeholder={
                    profile.kind === "school"
                      ? "e.g. Physics"
                      : "e.g. Data Structures and Algorithms"
                  }
                  value={newSubjectName}
                  disabled={creating}
                  onChange={(event) => {
                    setNewSubjectName(event.target.value);
                    setError("");
                  }}
                />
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

              <Button type="submit" disabled={creating} className="h-11 w-full text-base font-semibold">
                {creating ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Plus className="h-4 w-4" />
                )}
                {creating ? "Adding…" : "Add Subject"}
              </Button>
            </form>
          </Card>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {subjects.map((subject, idx) => {
            const topics = subject.topics ?? [];
            const total = topics.length;
            const done = topics.filter((topic) =>
              (completed[subject.id] ?? []).includes(topic.id),
            ).length;
            const percent = total > 0 ? Math.round((done / total) * 100) : 0;

            return (
              <div
                key={subject.id}
                style={{ animationDelay: `${Math.min(idx * 65, 390)}ms` }}
                className="group study-card-lift animate-card-rise relative flex flex-col rounded-2xl border bg-card p-5 shadow-card hover:border-primary/55"
              >
                <div className="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setCurrentSubjectId(subject.id);
                      void navigate({
                        to: "/subjects/$subjectId",
                        params: { subjectId: subject.id },
                      });
                    }}
                    className="flex min-w-0 flex-1 cursor-pointer items-start gap-3 text-left outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-accent text-primary ring-1 ring-primary/15 transition-colors duration-200 group-hover:bg-primary/10">
                      <AnimatedBookIcon className="h-6 w-6" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-bold leading-snug transition-colors group-hover:text-primary">
                        {subject.name}
                      </span>
                      <span className="mt-1 block text-xs text-muted-foreground">
                        {total > 0 ? `${done} of ${total} topics completed` : "Upload files to start"}
                      </span>
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setSubjectToDelete(subject)}
                    aria-label={`Delete ${subject.name}`}
                    className="shrink-0 cursor-pointer rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setCurrentSubjectId(subject.id);
                    void navigate({
                      to: "/subjects/$subjectId",
                      params: { subjectId: subject.id },
                    });
                  }}
                  className="mt-5 flex flex-1 cursor-pointer flex-col justify-end text-left outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <div className="mb-1.5 flex items-center justify-between text-xs font-medium text-muted-foreground">
                    <span>Progress</span>
                    <span className="font-bold tabular-nums text-foreground">{percent}%</span>
                  </div>
                  <Progress value={percent} aria-label={`${subject.name} progress`} className="h-2.5" />
                  <span className="mt-4 inline-flex items-center gap-1 text-xs font-bold text-primary">
                    Open subject{" "}
                    <ArrowRight className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-1" />
                  </span>
                </button>
              </div>
            );
          })}

          <Card
            style={{ animationDelay: `${Math.min(subjects.length * 65, 420)}ms` }}
            className="group/add study-card-lift animate-card-rise flex flex-col justify-between border-2 border-dashed border-primary/30 bg-muted/30 p-5 shadow-card hover:border-primary/60"
          >
            <div>
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent text-primary ring-1 ring-primary/15 transition-transform duration-200 group-hover/add:rotate-90">
                  <Plus className="h-4 w-4" />
                </span>
                <h2 className="font-bold">Add Subject</h2>
              </div>
              <p className="mt-2 text-xs text-muted-foreground">
                Add another subject to upload its syllabus, notes, or textbook.
              </p>
            </div>

            <form onSubmit={(event) => void handleAddSubject(event)} className="mt-4 space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="grid-subject-name" className="sr-only">
                  Subject Name
                </Label>
                <Input
                  id="grid-subject-name"
                  placeholder="Enter subject name"
                  value={newSubjectName}
                  disabled={creating}
                  onChange={(event) => {
                    setNewSubjectName(event.target.value);
                    setError("");
                  }}
                />
              </div>

              {error ? (
                <p
                  role="alert"
                  className="flex items-start gap-1.5 rounded-lg bg-destructive/10 px-2.5 py-1.5 text-xs font-medium text-destructive"
                >
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{error}</span>
                </p>
              ) : null}

              <Button type="submit" disabled={creating} className="w-full font-semibold">
                {creating ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Plus className="h-4 w-4" />
                )}
                {creating ? "Adding…" : "Add Subject"}
              </Button>
            </form>
          </Card>
        </div>
      )}

      <AlertDialog
        open={subjectToDelete !== null}
        onOpenChange={(open) => {
          if (!open && !deleting) setSubjectToDelete(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {subjectToDelete?.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently remove this subject along with its uploaded files, study guide,
              quiz history, flashcards, and chats.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={deleting}
              onClick={(event) => {
                event.preventDefault();
                void confirmDelete();
              }}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {deleting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
