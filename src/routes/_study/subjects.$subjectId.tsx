import { Link, createFileRoute } from "@tanstack/react-router";
import {
  AlertCircle,
  ArrowLeft,
  BookOpen,
  BookOpenCheck,
  CheckCircle2,
  FileCheck2,
  FileText,
  FileUp,
  Layers,
  ListChecks,
  Loader2,
  MessageSquare,
  Plus,
  Sparkles,
  Star,
  Trash2,
} from "lucide-react";
import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { toast } from "sonner";

import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useStudy } from "@/context/study-context";
import { ApiError, errorMessage } from "@/lib/api";
import { pageHead } from "@/lib/seo";
import { subjectMeta, type SubjectFile, type SubjectFileCategory } from "@/lib/study-data";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_study/subjects/$subjectId")({
  head: () =>
    pageHead(
      "Subject",
      "Upload syllabus, notes, and textbook PDFs to generate AI study material.",
    ),
  component: SubjectPage,
});

const MAX_FILE_BYTES = 10 * 1024 * 1024;
const GENERATE_STEPS = [
  "Reading your uploaded files...",
  "Finding important topics...",
  "Building your study guide...",
  "Preparing expected questions...",
  "Almost done organizing your notes...",
];

const STUDY_TOOLS = [
  {
    to: "/topics",
    label: "Important Topics",
    description: "Priority-tagged exam topics",
    icon: Star,
  },
  {
    to: "/study-guide",
    label: "Study Guide",
    description: "Ordered High to Low plan",
    icon: BookOpenCheck,
  },
  {
    to: "/quiz",
    label: "Quiz",
    description: "Practice MCQs & scoring",
    icon: ListChecks,
  },
  {
    to: "/flashcards",
    label: "Flashcards",
    description: "Quick revision flip cards",
    icon: Layers,
  },
  {
    to: "/chat",
    label: "AI Chat",
    description: "Ask questions about files",
    icon: MessageSquare,
  },
  {
    to: "/papers",
    label: "Papers",
    description: "Expected & past questions",
    icon: FileText,
  },
] as const;

function validatePdfFile(file: File): string | null {
  if (!file.name.toLowerCase().endsWith(".pdf")) {
    return "Only PDF files (.pdf) are supported.";
  }
  if (file.size > MAX_FILE_BYTES) {
    return "File is too large. Please choose a PDF smaller than 10 MB.";
  }
  return null;
}

function SubjectPage() {
  const { subjectId } = Route.useParams();
  const {
    subjects,
    setCurrentSubjectId,
    uploadSubjectFile,
    deleteSubjectFile,
    generateSubjectMaterial,
  } = useStudy();

  const subject = subjects.find((s) => s.id === subjectId) ?? null;

  const syllabusInputRef = useRef<HTMLInputElement>(null);
  const notesInputRef = useRef<HTMLInputElement>(null);
  const textbookInputRef = useRef<HTMLInputElement>(null);

  const [uploadingCategory, setUploadingCategory] = useState<SubjectFileCategory | null>(null);
  const [deletingFileId, setDeletingFileId] = useState<string | null>(null);
  const [uploadErrors, setUploadErrors] = useState<Partial<Record<SubjectFileCategory, string>>>({});
  const [generating, setGenerating] = useState(false);
  const [progressStep, setProgressStep] = useState(0);
  const [generateError, setGenerateError] = useState("");
  const [shortContentWarning, setShortContentWarning] = useState("");
  const [justGenerated, setJustGenerated] = useState(false);

  useEffect(() => {
    if (subject) {
      setCurrentSubjectId(subject.id);
    }
  }, [subject?.id, setCurrentSubjectId]);

  useEffect(() => {
    setGenerateError("");
    setShortContentWarning("");
    setUploadErrors({});
    setJustGenerated(false);
  }, [subjectId]);

  useEffect(() => {
    if (!generating) {
      setProgressStep(0);
      return;
    }
    const timer = window.setInterval(() => {
      setProgressStep((prev) => (prev < GENERATE_STEPS.length - 1 ? prev + 1 : prev));
    }, 4000);
    return () => window.clearInterval(timer);
  }, [generating]);

  if (!subject) {
    return (
      <div>
        <Button asChild variant="ghost" size="sm" className="mb-4">
          <Link to="/dashboard">
            <ArrowLeft className="h-4 w-4" /> Back to Dashboard
          </Link>
        </Button>
        <Card className="flex flex-col items-center justify-center p-10 text-center">
          <BookOpen className="h-10 w-10 text-muted-foreground" />
          <h1 className="mt-4 text-xl font-bold">Subject not found</h1>
          <p className="mt-1 max-w-md text-sm text-muted-foreground">
            This subject may have been deleted or belongs to another account.
          </p>
          <Button asChild className="mt-5">
            <Link to="/dashboard">Go to Dashboard</Link>
          </Button>
        </Card>
      </div>
    );
  }

  const files: SubjectFile[] = subject.files ?? [];
  const syllabusFile = files.find((f) => f.category === "syllabus") ?? null;
  const noteFiles = files.filter((f) => f.category === "notes");
  const textbookFile = files.find((f) => f.category === "textbook") ?? null;

  const isLegacySyllabus =
    Boolean(subject.hasLegacySyllabus) || Boolean(syllabusFile?.isLegacy);
  const hasRealSyllabusFile = Boolean(syllabusFile && !syllabusFile.isLegacy);
  const hasSyllabus = Boolean(syllabusFile || isLegacySyllabus);
  const totalUploadedCount =
    (hasSyllabus ? 1 : 0) + noteFiles.length + (textbookFile ? 1 : 0);
  const canGenerate = totalUploadedCount >= 1;
  const hasGeneratedMaterial = Boolean(subject.topics && subject.topics.length > 0);
  const totalChars = files.reduce((sum, f) => sum + (f.charCount || 0), 0);

  const meta = subjectMeta(subject).replace(/^[ ·]+|[ ·]+$/g, "");

  const handleUpload = async (
    category: SubjectFileCategory,
    event: ChangeEvent<HTMLInputElement>,
  ) => {
    const picked = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (picked.length === 0) return;

    setUploadErrors((prev) => ({ ...prev, [category]: "" }));
    setGenerateError("");
    setShortContentWarning("");
    setJustGenerated(false);

    const filesToUpload = category === "notes" ? picked : [picked[0]];
    setUploadingCategory(category);

    let lastErr = "";
    try {
      for (const file of filesToUpload) {
        const validationError = validatePdfFile(file);
        if (validationError) {
          lastErr = validationError;
          toast.error(validationError);
          continue;
        }
        try {
          const res = await uploadSubjectFile(subject.id, category, file);
          toast.success(`Uploaded ${res.file.fileName}`);
        } catch (err) {
          const msg = errorMessage(err, `Could not read ${file.name}. Please try another PDF.`);
          lastErr = msg;
          toast.error(msg);
        }
      }
      if (lastErr) {
        setUploadErrors((prev) => ({ ...prev, [category]: lastErr }));
      }
    } finally {
      setUploadingCategory(null);
    }
  };

  const handleDeleteFile = async (file: SubjectFile) => {
    setDeletingFileId(file.id);
    setGenerateError("");
    setShortContentWarning("");
    try {
      await deleteSubjectFile(subject.id, file.id);
      toast.success(`Removed ${file.fileName}`);
    } catch (err) {
      toast.error(errorMessage(err, `Could not remove ${file.fileName}.`));
    } finally {
      setDeletingFileId(null);
    }
  };

  const handleGenerate = async () => {
    if (!canGenerate || generating) return;

    setGenerateError("");
    setShortContentWarning("");
    setJustGenerated(false);
    setGenerating(true);

    try {
      await generateSubjectMaterial(subject.id);
      setJustGenerated(true);
      toast.success(`Study material ready for ${subject.name}`);
    } catch (err) {
      const msg = errorMessage(err, "Failed to generate study material. Please try again.");
      if (err instanceof ApiError && err.status === 422) {
        setShortContentWarning(msg);
      } else {
        setGenerateError(msg);
      }
      toast.error(msg);
    } finally {
      setGenerating(false);
    }
  };

  const busy = generating || uploadingCategory !== null || deletingFileId !== null;

  return (
    <div>
      <Button asChild variant="ghost" size="sm" className="mb-3 -ml-2">
        <Link to="/dashboard">
          <ArrowLeft className="h-4 w-4" /> Back to Dashboard
        </Link>
      </Button>

      <PageHeader
        title={subject.name}
        description={
          meta && meta !== "·"
            ? `${meta} · Upload your Syllabus, Notes, or Textbook PDFs to generate study material.`
            : "Upload your Syllabus, Notes, or Textbook PDFs to generate study material."
        }
      />

      <div className="grid gap-4 lg:grid-cols-3">
        {/* 1. Syllabus (single PDF) */}
        <Card className="flex flex-col p-5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="font-bold">Syllabus</h2>
              <p className="text-xs text-muted-foreground">Upload 1 PDF</p>
            </div>
            {hasSyllabus ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-success/15 px-2.5 py-0.5 text-xs font-semibold text-success">
                <CheckCircle2 className="h-3.5 w-3.5" /> Uploaded
              </span>
            ) : null}
          </div>

          <input
            ref={syllabusInputRef}
            type="file"
            accept=".pdf,application/pdf"
            disabled={busy}
            className="sr-only"
            aria-label="Upload Syllabus PDF"
            onChange={(event) => void handleUpload("syllabus", event)}
          />

          <div className="mt-4 flex flex-1 flex-col justify-between gap-3">
            {hasRealSyllabusFile && syllabusFile ? (
              <div className="rounded-xl border bg-muted/40 p-3.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 items-start gap-2.5">
                    <FileCheck2 className="mt-0.5 h-5 w-5 shrink-0 text-success" />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold" title={syllabusFile.fileName}>
                        {syllabusFile.fileName}
                      </p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {syllabusFile.pageCount} page{syllabusFile.pageCount === 1 ? "" : "s"} ·{" "}
                        {syllabusFile.charCount.toLocaleString()} chars
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleDeleteFile(syllabusFile)}
                    aria-label={`Delete syllabus ${syllabusFile.fileName}`}
                    className="shrink-0 rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive disabled:opacity-50"
                  >
                    {deletingFileId === syllabusFile.id ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Trash2 className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>
            ) : isLegacySyllabus ? (
              <div className="rounded-xl border border-success/40 bg-success/5 p-3.5">
                <div className="flex items-start gap-2.5">
                  <FileCheck2 className="mt-0.5 h-5 w-5 shrink-0 text-success" />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-success">
                      Syllabus: already uploaded
                    </p>
                    {syllabusFile?.fileName || subject.fileName ? (
                      <p
                        className="mt-0.5 truncate text-xs text-muted-foreground"
                        title={syllabusFile?.fileName || subject.fileName || ""}
                      >
                        {syllabusFile?.fileName || subject.fileName}
                      </p>
                    ) : null}
                  </div>
                </div>
              </div>
            ) : (
              <button
                type="button"
                disabled={busy}
                onClick={() => syllabusInputRef.current?.click()}
                className="flex flex-1 flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-input bg-muted/40 px-4 py-7 text-center transition-colors hover:border-primary hover:bg-accent disabled:opacity-60"
              >
                {uploadingCategory === "syllabus" ? (
                  <Loader2 className="h-5 w-5 animate-spin text-primary" />
                ) : (
                  <FileUp className="h-5 w-5 text-accent-foreground" />
                )}
                <span className="text-sm font-semibold">
                  {uploadingCategory === "syllabus" ? "Uploading…" : "Upload Syllabus PDF"}
                </span>
                <span className="text-xs text-muted-foreground">PDF only, max 10 MB</span>
              </button>
            )}

            {hasSyllabus ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={() => syllabusInputRef.current?.click()}
                className="w-full"
              >
                {uploadingCategory === "syllabus" ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <FileUp className="h-4 w-4" />
                )}
                {uploadingCategory === "syllabus" ? "Uploading…" : "Replace Syllabus PDF"}
              </Button>
            ) : null}

            {uploadErrors.syllabus ? (
              <p
                role="alert"
                className="flex items-start gap-1.5 rounded-lg bg-destructive/10 px-2.5 py-2 text-xs font-medium text-destructive"
              >
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{uploadErrors.syllabus}</span>
              </p>
            ) : null}
          </div>
        </Card>

        {/* 2. Notes (multiple PDFs) */}
        <Card className="flex flex-col p-5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="font-bold">Notes</h2>
              <p className="text-xs text-muted-foreground">
                Upload many PDFs ({noteFiles.length} added)
              </p>
            </div>
            <Button
              type="button"
              size="icon"
              variant="secondary"
              disabled={busy}
              onClick={() => notesInputRef.current?.click()}
              aria-label="Add Notes PDF"
              className="h-8 w-8 shrink-0 rounded-full"
            >
              {uploadingCategory === "notes" ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Plus className="h-4 w-4" />
              )}
            </Button>
          </div>

          <input
            ref={notesInputRef}
            type="file"
            accept=".pdf,application/pdf"
            multiple
            disabled={busy}
            className="sr-only"
            aria-label="Upload Notes PDFs"
            onChange={(event) => void handleUpload("notes", event)}
          />

          <div className="mt-4 flex flex-1 flex-col justify-between gap-3">
            {noteFiles.length === 0 ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => notesInputRef.current?.click()}
                className="flex flex-1 flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-input bg-muted/40 px-4 py-7 text-center transition-colors hover:border-primary hover:bg-accent disabled:opacity-60"
              >
                {uploadingCategory === "notes" ? (
                  <Loader2 className="h-5 w-5 animate-spin text-primary" />
                ) : (
                  <FileUp className="h-5 w-5 text-accent-foreground" />
                )}
                <span className="text-sm font-semibold">
                  {uploadingCategory === "notes" ? "Uploading…" : "Upload Notes PDFs"}
                </span>
                <span className="text-xs text-muted-foreground">
                  One or more PDFs, max 10 MB each
                </span>
              </button>
            ) : (
              <ul className="max-h-48 space-y-2 overflow-y-auto pr-1" aria-label="Uploaded notes">
                {noteFiles.map((file) => (
                  <li
                    key={file.id}
                    className="flex items-center justify-between gap-2 rounded-xl border bg-muted/40 px-3 py-2.5"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <FileText className="h-4 w-4 shrink-0 text-primary" />
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold" title={file.fileName}>
                          {file.fileName}
                        </p>
                        <p className="text-[11px] text-muted-foreground">
                          {file.pageCount} page{file.pageCount === 1 ? "" : "s"}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleDeleteFile(file)}
                      aria-label={`Delete note ${file.fileName}`}
                      className="shrink-0 rounded-lg p-1 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive disabled:opacity-50"
                    >
                      {deletingFileId === file.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Trash2 className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </li>
                ))}
              </ul>
            )}

            {noteFiles.length > 0 ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={() => notesInputRef.current?.click()}
                className="w-full"
              >
                {uploadingCategory === "notes" ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Plus className="h-4 w-4" />
                )}
                {uploadingCategory === "notes" ? "Uploading…" : "Add more Notes"}
              </Button>
            ) : null}

            {uploadErrors.notes ? (
              <p
                role="alert"
                className="flex items-start gap-1.5 rounded-lg bg-destructive/10 px-2.5 py-2 text-xs font-medium text-destructive"
              >
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{uploadErrors.notes}</span>
              </p>
            ) : null}
          </div>
        </Card>

        {/* 3. Textbook (single PDF) */}
        <Card className="flex flex-col p-5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="font-bold">Textbook</h2>
              <p className="text-xs text-muted-foreground">Upload 1 PDF</p>
            </div>
            {textbookFile ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-success/15 px-2.5 py-0.5 text-xs font-semibold text-success">
                <CheckCircle2 className="h-3.5 w-3.5" /> Uploaded
              </span>
            ) : null}
          </div>

          <input
            ref={textbookInputRef}
            type="file"
            accept=".pdf,application/pdf"
            disabled={busy}
            className="sr-only"
            aria-label="Upload Textbook PDF"
            onChange={(event) => void handleUpload("textbook", event)}
          />

          <div className="mt-4 flex flex-1 flex-col justify-between gap-3">
            {textbookFile ? (
              <div className="rounded-xl border bg-muted/40 p-3.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 items-start gap-2.5">
                    <FileCheck2 className="mt-0.5 h-5 w-5 shrink-0 text-success" />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold" title={textbookFile.fileName}>
                        {textbookFile.fileName}
                      </p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {textbookFile.pageCount} page{textbookFile.pageCount === 1 ? "" : "s"} ·{" "}
                        {textbookFile.charCount.toLocaleString()} chars
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleDeleteFile(textbookFile)}
                    aria-label={`Delete textbook ${textbookFile.fileName}`}
                    className="shrink-0 rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive disabled:opacity-50"
                  >
                    {deletingFileId === textbookFile.id ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Trash2 className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                disabled={busy}
                onClick={() => textbookInputRef.current?.click()}
                className="flex flex-1 flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-input bg-muted/40 px-4 py-7 text-center transition-colors hover:border-primary hover:bg-accent disabled:opacity-60"
              >
                {uploadingCategory === "textbook" ? (
                  <Loader2 className="h-5 w-5 animate-spin text-primary" />
                ) : (
                  <FileUp className="h-5 w-5 text-accent-foreground" />
                )}
                <span className="text-sm font-semibold">
                  {uploadingCategory === "textbook" ? "Uploading…" : "Upload Textbook PDF"}
                </span>
                <span className="text-xs text-muted-foreground">PDF only, max 10 MB</span>
              </button>
            )}

            {textbookFile ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={() => textbookInputRef.current?.click()}
                className="w-full"
              >
                {uploadingCategory === "textbook" ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <FileUp className="h-4 w-4" />
                )}
                {uploadingCategory === "textbook" ? "Uploading…" : "Replace Textbook PDF"}
              </Button>
            ) : null}

            {uploadErrors.textbook ? (
              <p
                role="alert"
                className="flex items-start gap-1.5 rounded-lg bg-destructive/10 px-2.5 py-2 text-xs font-medium text-destructive"
              >
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{uploadErrors.textbook}</span>
              </p>
            ) : null}
          </div>
        </Card>
      </div>

      {/* Generate Study Material panel */}
      <Card className="mt-6 p-5 sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-lg font-bold">Generate Study Material</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {canGenerate
                ? totalUploadedCount === 1
                  ? "Ready to generate from your 1 uploaded file."
                  : `Ready to generate from all ${totalUploadedCount} uploaded files together.`
                : "Upload at least one PDF (Syllabus, Notes, or Textbook) to get started."}
            </p>
          </div>
          <Button
            type="button"
            disabled={!canGenerate || busy}
            onClick={() => void handleGenerate()}
            className="h-11 shrink-0 px-6 text-base font-semibold"
          >
            {generating ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Sparkles className="h-4 w-4" />
            )}
            {generating ? GENERATE_STEPS[progressStep] : "Generate Study Material"}
          </Button>
        </div>

        {generating && totalChars > 12000 ? (
          <p className="mt-3 text-xs text-muted-foreground">
            Large study material detected — we&apos;re reading every section so nothing important
            is missed.
          </p>
        ) : null}

        {shortContentWarning ? (
          <div
            role="alert"
            className="mt-4 flex items-start gap-3 rounded-xl border border-warning/40 bg-warning/10 p-4 text-sm"
          >
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-warning" />
            <div>
              <p className="font-semibold">A bit more content is needed</p>
              <p className="mt-0.5 text-muted-foreground">{shortContentWarning}</p>
            </div>
          </div>
        ) : null}

        {generateError ? (
          <p
            role="alert"
            className="mt-4 flex items-start gap-2 rounded-xl bg-destructive/10 px-3 py-2.5 text-sm font-medium text-destructive"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{generateError}</span>
          </p>
        ) : null}

        {justGenerated ? (
          <p className="mt-4 flex items-center gap-2 rounded-xl bg-success/10 px-3.5 py-2.5 text-sm font-semibold text-success">
            <CheckCircle2 className="h-4 w-4 shrink-0" /> Study material ready for {subject.name}
          </p>
        ) : null}
      </Card>

      {/* Study pages */}
      {hasGeneratedMaterial ? (
        <section className="mt-8">
          <h2 className="mb-3 text-lg font-bold">Study Tools</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {STUDY_TOOLS.map((tool) => (
              <Link
                key={tool.to}
                to={tool.to}
                onClick={() => setCurrentSubjectId(subject.id)}
                className={cn(
                  "flex items-center gap-3.5 rounded-2xl border bg-card p-4 shadow-card transition-all",
                  "hover:border-primary/60 hover:bg-accent/40 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring",
                )}
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent text-accent-foreground">
                  <tool.icon className="h-5 w-5" />
                </span>
                <div className="min-w-0">
                  <p className="font-bold leading-snug">{tool.label}</p>
                  <p className="truncate text-xs text-muted-foreground">{tool.description}</p>
                </div>
              </Link>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}
