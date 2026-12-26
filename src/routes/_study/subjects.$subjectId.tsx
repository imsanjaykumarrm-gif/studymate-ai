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
import { useEffect, useRef, useState, type ChangeEvent, type DragEvent } from "react";
import { toast } from "sonner";

import { PageHeader } from "@/components/page-header";
import { PriorityBadge } from "@/components/priority-badge";
import {
  AnimatedTick,
  BookReadingLoader,
  EmptyStateIllustration,
} from "@/components/study-animations";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useStudy } from "@/context/study-context";
import { ApiError, errorMessage } from "@/lib/api";
import { pageHead } from "@/lib/seo";
import {
  sortByPriority,
  subjectMeta,
  type SubjectFile,
  type SubjectFileCategory,
} from "@/lib/study-data";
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

type MaterialTab = "topics" | "guide" | "questions" | "quiz" | "flashcards";

function FileStatusBadge({ generated }: { generated: boolean }) {
  return generated ? (
    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-success/12 px-2 py-0.5 text-[11px] font-bold text-success ring-1 ring-success/20">
      <AnimatedTick className="h-3.5 w-3.5" /> Generated
    </span>
  ) : (
    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-highlight/14 px-2 py-0.5 text-[11px] font-bold text-highlight-foreground ring-1 ring-highlight/25">
      <Sparkles className="h-3 w-3 text-highlight" /> New
    </span>
  );
}

function SubjectPage() {
  const { subjectId } = Route.useParams();
  const {
    subjects,
    setCurrentSubjectId,
    uploadSubjectFile,
    deleteSubjectFile,
    generateSubjectMaterial,
    activeFileIdBySubject,
    setActiveFileId,
  } = useStudy();

  const subject = subjects.find((s) => s.id === subjectId) ?? null;

  const syllabusInputRef = useRef<HTMLInputElement>(null);
  const notesInputRef = useRef<HTMLInputElement>(null);
  const textbookInputRef = useRef<HTMLInputElement>(null);

  const [uploadingCategory, setUploadingCategory] = useState<SubjectFileCategory | null>(null);
  const [dragOverCategory, setDragOverCategory] = useState<SubjectFileCategory | null>(null);
  const [justUploadedIds, setJustUploadedIds] = useState<Set<string>>(() => new Set());
  const [deletingFileId, setDeletingFileId] = useState<string | null>(null);
  const [uploadErrors, setUploadErrors] = useState<Partial<Record<SubjectFileCategory, string>>>({});
  const [generating, setGenerating] = useState(false);
  const [progressStep, setProgressStep] = useState(0);
  const [generateError, setGenerateError] = useState("");
  const [shortContentWarning, setShortContentWarning] = useState("");
  const [statusMessage, setStatusMessage] = useState("");
  const [infoMessage, setInfoMessage] = useState("");
  const [materialTab, setMaterialTab] = useState<MaterialTab>("topics");

  useEffect(() => {
    if (subject) {
      setCurrentSubjectId(subject.id);
    }
  }, [subject?.id, setCurrentSubjectId]);

  useEffect(() => {
    setGenerateError("");
    setShortContentWarning("");
    setUploadErrors({});
    setStatusMessage("");
    setInfoMessage("");
    setMaterialTab("topics");
    setDragOverCategory(null);
    setJustUploadedIds(new Set());
  }, [subjectId]);

  const handleDragEnterOrOver = (category: SubjectFileCategory, event: DragEvent) => {
    event.preventDefault();
    event.stopPropagation();
    if (dragOverCategory !== category) setDragOverCategory(category);
  };

  const handleDragLeave = (category: SubjectFileCategory, event: DragEvent) => {
    event.preventDefault();
    event.stopPropagation();
    if (dragOverCategory === category) setDragOverCategory(null);
  };

  const handleDropVisualOnly = (event: DragEvent) => {
    event.preventDefault();
    event.stopPropagation();
    setDragOverCategory(null);
  };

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
  const newFiles = files.filter((f) => !f.isGenerated);
  const generatedFiles = files.filter((f) => Boolean(f.isGenerated));
  const hasLegacyOnlyGenerated =
    files.length === 0 && Boolean(subject.isGenerated) && Boolean(subject.topics?.length);
  const allAlreadyGenerated =
    (files.length > 0 && newFiles.length === 0) || hasLegacyOnlyGenerated;
  const canGenerate = totalUploadedCount >= 1;
  const hasCombinedMaterial = Boolean(
    (subject.topics && subject.topics.length > 0) ||
      (subject.studyGuide && subject.studyGuide.length > 0) ||
      (subject.expectedQuestions && subject.expectedQuestions.length > 0) ||
      (subject.quiz && subject.quiz.length > 0) ||
      (subject.flashcards && subject.flashcards.length > 0),
  );
  const totalChars = newFiles.reduce((sum, f) => sum + (f.charCount || 0), 0);

  const selectedFileId = activeFileIdBySubject[subject.id] ?? null;
  const selectedFile =
    selectedFileId !== null ? (files.find((f) => f.id === selectedFileId) ?? null) : null;

  const activeTopics = selectedFile
    ? sortByPriority(selectedFile.topics ?? [])
    : sortByPriority(subject.topics ?? []);
  const activeGuide = selectedFile
    ? sortByPriority(selectedFile.studyGuide ?? [])
    : sortByPriority(subject.studyGuide ?? []);
  const activeQuestions = selectedFile
    ? sortByPriority(selectedFile.expectedQuestions ?? [])
    : sortByPriority(subject.expectedQuestions ?? []);
  const activeQuiz = selectedFile ? (selectedFile.quiz ?? []) : (subject.quiz ?? []);
  const activeFlashcards = selectedFile
    ? sortByPriority(selectedFile.flashcards ?? [])
    : sortByPriority(subject.flashcards ?? []);
  const activeHasMaterial = selectedFile
    ? Boolean(selectedFile.isGenerated)
    : hasCombinedMaterial;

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
    setStatusMessage("");
    setInfoMessage("");

    const filesToUpload = category === "notes" ? picked : picked.slice(0, 1);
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
          setJustUploadedIds((prev) => {
            const next = new Set(prev);
            next.add(res.file.id);
            return next;
          });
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
    setStatusMessage("");
    setInfoMessage("");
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
    setStatusMessage("");
    setInfoMessage("");

    if (allAlreadyGenerated) {
      const msg = "Everything is already generated. Upload a new PDF to generate more study material.";
      setInfoMessage(msg);
      toast.info("Everything is already generated.");
      return;
    }

    setGenerating(true);

    try {
      const result = await generateSubjectMaterial(subject.id);
      if (result.alreadyGenerated) {
        const msg =
          result.message ||
          "Everything is already generated. Upload a new PDF to generate more study material.";
        setInfoMessage(msg);
        toast.info("Everything is already generated.");
      } else {
        const count = result.generatedCount ?? 0;
        const msg =
          count === 1
            ? "Generated study material for 1 new file and merged it into the combined view."
            : count > 1
              ? `Generated study material for ${count} new files and merged them into the combined view.`
              : `Study material ready for ${subject.name}`;
        setStatusMessage(msg);
        toast.success(msg);
      }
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
        <Card
          onDragEnter={(e) => handleDragEnterOrOver("syllabus", e)}
          onDragOver={(e) => handleDragEnterOrOver("syllabus", e)}
          onDragLeave={(e) => handleDragLeave("syllabus", e)}
          onDrop={handleDropVisualOnly}
          className={cn(
            "animate-card-rise flex flex-col p-5 transition-[border-color,box-shadow,transform] duration-200",
            dragOverCategory === "syllabus" && "scale-[1.01] border-primary ring-2 ring-primary/30 shadow-card-hover",
          )}
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="font-bold">Syllabus</h2>
              <p className="text-xs text-muted-foreground">Upload 1 PDF</p>
            </div>
            {hasSyllabus ? (
              <span className="animate-gentle-pop inline-flex items-center gap-1 rounded-full bg-success/12 px-2.5 py-0.5 text-xs font-bold text-success ring-1 ring-success/20">
                <AnimatedTick className="h-3.5 w-3.5" /> Uploaded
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
              <div
                onClick={() => setActiveFileId(subject.id, syllabusFile.id)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    setActiveFileId(subject.id, syllabusFile.id);
                  }
                }}
                aria-pressed={selectedFileId === syllabusFile.id}
                className={cn(
                  "cursor-pointer rounded-xl border bg-muted/40 p-3.5 transition-colors hover:border-primary/60",
                  justUploadedIds.has(syllabusFile.id) && "animate-paper-fly-in",
                  selectedFileId === syllabusFile.id && "border-primary bg-accent/40 ring-1 ring-primary/30",
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 items-start gap-2.5">
                    <FileCheck2
                      className={cn(
                        "mt-0.5 h-5 w-5 shrink-0",
                        syllabusFile.isGenerated ? "text-success" : "text-warning",
                      )}
                    />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold" title={syllabusFile.fileName}>
                        {syllabusFile.fileName}
                      </p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {syllabusFile.pageCount} page{syllabusFile.pageCount === 1 ? "" : "s"} ·{" "}
                        {syllabusFile.charCount.toLocaleString()} chars
                      </p>
                      <div className="mt-1.5">
                        <FileStatusBadge generated={Boolean(syllabusFile.isGenerated)} />
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={(e) => {
                      e.stopPropagation();
                      void handleDeleteFile(syllabusFile);
                    }}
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
              <div
                onClick={() =>
                  setActiveFileId(subject.id, syllabusFile ? syllabusFile.id : null)
                }
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    setActiveFileId(subject.id, syllabusFile ? syllabusFile.id : null);
                  }
                }}
                className={cn(
                  "cursor-pointer rounded-xl border border-success/40 bg-success/5 p-3.5 transition-colors hover:border-primary/60",
                  syllabusFile &&
                    selectedFileId === syllabusFile.id &&
                    "border-primary ring-1 ring-primary/30",
                )}
              >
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
                    <div className="mt-1.5">
                      <FileStatusBadge
                        generated={
                          syllabusFile
                            ? Boolean(syllabusFile.isGenerated)
                            : Boolean(subject.isGenerated)
                        }
                      />
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <button
                type="button"
                disabled={busy}
                onClick={() => syllabusInputRef.current?.click()}
                className={cn(
                  "group/drop flex flex-1 cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-input bg-muted/40 px-4 py-7 text-center transition-[border-color,background-color,transform] duration-200 hover:border-primary hover:bg-accent disabled:opacity-60",
                  dragOverCategory === "syllabus" && "scale-[1.01] border-primary bg-accent",
                )}
              >
                {uploadingCategory === "syllabus" ? (
                  <Loader2 className="h-5 w-5 animate-spin text-primary" />
                ) : (
                  <FileUp className="h-6 w-6 text-primary transition-transform duration-200 group-hover/drop:-translate-y-1" />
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
        <Card
          style={{ animationDelay: "70ms" }}
          onDragEnter={(e) => handleDragEnterOrOver("notes", e)}
          onDragOver={(e) => handleDragEnterOrOver("notes", e)}
          onDragLeave={(e) => handleDragLeave("notes", e)}
          onDrop={handleDropVisualOnly}
          className={cn(
            "animate-card-rise flex flex-col p-5 transition-[border-color,box-shadow,transform] duration-200",
            dragOverCategory === "notes" && "scale-[1.01] border-primary ring-2 ring-primary/30 shadow-card-hover",
          )}
        >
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
                className={cn(
                  "group/drop flex flex-1 cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-input bg-muted/40 px-4 py-7 text-center transition-[border-color,background-color,transform] duration-200 hover:border-primary hover:bg-accent disabled:opacity-60",
                  dragOverCategory === "notes" && "scale-[1.01] border-primary bg-accent",
                )}
              >
                {uploadingCategory === "notes" ? (
                  <Loader2 className="h-5 w-5 animate-spin text-primary" />
                ) : (
                  <FileUp className="h-6 w-6 text-primary transition-transform duration-200 group-hover/drop:-translate-y-1" />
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
                    onClick={() => setActiveFileId(subject.id, file.id)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        setActiveFileId(subject.id, file.id);
                      }
                    }}
                    aria-pressed={selectedFileId === file.id}
                    className={cn(
                      "flex cursor-pointer items-center justify-between gap-2 rounded-xl border bg-muted/40 px-3 py-2.5 transition-colors hover:border-primary/60",
                      justUploadedIds.has(file.id) && "animate-paper-fly-in",
                      selectedFileId === file.id &&
                        "border-primary bg-accent/40 ring-1 ring-primary/30",
                    )}
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <FileText
                        className={cn(
                          "h-4 w-4 shrink-0",
                          file.isGenerated ? "text-success" : "text-primary",
                        )}
                      />
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold" title={file.fileName}>
                          {file.fileName}
                        </p>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                          <span className="text-[11px] text-muted-foreground">
                            {file.pageCount} page{file.pageCount === 1 ? "" : "s"}
                          </span>
                          <FileStatusBadge generated={Boolean(file.isGenerated)} />
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleDeleteFile(file);
                      }}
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
        <Card
          style={{ animationDelay: "140ms" }}
          onDragEnter={(e) => handleDragEnterOrOver("textbook", e)}
          onDragOver={(e) => handleDragEnterOrOver("textbook", e)}
          onDragLeave={(e) => handleDragLeave("textbook", e)}
          onDrop={handleDropVisualOnly}
          className={cn(
            "animate-card-rise flex flex-col p-5 transition-[border-color,box-shadow,transform] duration-200",
            dragOverCategory === "textbook" && "scale-[1.01] border-primary ring-2 ring-primary/30 shadow-card-hover",
          )}
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="font-bold">Textbook</h2>
              <p className="text-xs text-muted-foreground">Upload 1 PDF</p>
            </div>
            {textbookFile ? (
              <span className="animate-gentle-pop inline-flex items-center gap-1 rounded-full bg-success/12 px-2.5 py-0.5 text-xs font-bold text-success ring-1 ring-success/20">
                <AnimatedTick className="h-3.5 w-3.5" /> Uploaded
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
              <div
                onClick={() => setActiveFileId(subject.id, textbookFile.id)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    setActiveFileId(subject.id, textbookFile.id);
                  }
                }}
                aria-pressed={selectedFileId === textbookFile.id}
                className={cn(
                  "cursor-pointer rounded-xl border bg-muted/40 p-3.5 transition-colors hover:border-primary/60",
                  justUploadedIds.has(textbookFile.id) && "animate-paper-fly-in",
                  selectedFileId === textbookFile.id &&
                    "border-primary bg-accent/40 ring-1 ring-primary/30",
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 items-start gap-2.5">
                    <FileCheck2
                      className={cn(
                        "mt-0.5 h-5 w-5 shrink-0",
                        textbookFile.isGenerated ? "text-success" : "text-warning",
                      )}
                    />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold" title={textbookFile.fileName}>
                        {textbookFile.fileName}
                      </p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {textbookFile.pageCount} page{textbookFile.pageCount === 1 ? "" : "s"} ·{" "}
                        {textbookFile.charCount.toLocaleString()} chars
                      </p>
                      <div className="mt-1.5">
                        <FileStatusBadge generated={Boolean(textbookFile.isGenerated)} />
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={(e) => {
                      e.stopPropagation();
                      void handleDeleteFile(textbookFile);
                    }}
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
                className={cn(
                  "group/drop flex flex-1 cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-input bg-muted/40 px-4 py-7 text-center transition-[border-color,background-color,transform] duration-200 hover:border-primary hover:bg-accent disabled:opacity-60",
                  dragOverCategory === "textbook" && "scale-[1.01] border-primary bg-accent",
                )}
              >
                {uploadingCategory === "textbook" ? (
                  <Loader2 className="h-5 w-5 animate-spin text-primary" />
                ) : (
                  <FileUp className="h-6 w-6 text-primary transition-transform duration-200 group-hover/drop:-translate-y-1" />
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
              {!canGenerate
                ? "Upload at least one PDF (Syllabus, Notes, or Textbook) to get started."
                : allAlreadyGenerated
                  ? "Everything is already generated. Upload a new PDF to generate more study material."
                  : generatedFiles.length > 0
                    ? `Ready to generate for ${newFiles.length} new file${newFiles.length === 1 ? "" : "s"} and merge with ${generatedFiles.length} already generated.`
                    : newFiles.length === 1
                      ? "Ready to generate study material for 1 new file."
                      : `Ready to generate study material for ${newFiles.length} new files.`}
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

        {generating ? (
          <div className="animate-fade-in mt-5 rounded-xl border border-primary/20 bg-muted/40 px-4 py-5">
            <BookReadingLoader
              compact
              title={GENERATE_STEPS[progressStep] ?? "Reading your uploaded files..."}
              subtitle={
                totalChars > 12000
                  ? "Large new file detected — we're reading every section so nothing important is missed. Already-generated files are reused without regenerating."
                  : "Turning your uploaded PDFs into topics, a study guide, quiz questions, and flashcards."
              }
            />
          </div>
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

        {infoMessage ? (
          <p
            role="status"
            className="mt-4 flex items-center gap-2 rounded-xl bg-accent px-3.5 py-2.5 text-sm font-semibold text-accent-foreground"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" /> {infoMessage}
          </p>
        ) : null}

        {statusMessage ? (
          <p className="animate-gentle-pop mt-4 flex items-center gap-2 rounded-xl bg-success/10 px-3.5 py-2.5 text-sm font-semibold text-success ring-1 ring-success/20">
            <AnimatedTick className="h-4 w-4 shrink-0" /> {statusMessage}
          </p>
        ) : null}
      </Card>

      {/* File / Combined view switcher + saved material viewer */}
      {(files.length > 0 || hasCombinedMaterial) ? (
        <section className="mt-6 space-y-4">
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Select study material view">
            <button
              type="button"
              onClick={() => setActiveFileId(subject.id, null)}
              aria-pressed={selectedFile === null}
              className={cn(
                "inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors outline-hidden focus-visible:ring-2 focus-visible:ring-ring",
                selectedFile === null
                  ? "border-primary bg-primary text-primary-foreground"
                  : "bg-card hover:bg-accent",
              )}
            >
              <span>All files (Combined)</span>
              <span
                className={cn(
                  "rounded-full px-1.5 py-0.5 text-[10px]",
                  selectedFile === null
                    ? "bg-primary-foreground/20 text-primary-foreground"
                    : "bg-muted text-muted-foreground",
                )}
              >
                {(subject.topics ?? []).length}
              </span>
            </button>
            {files.map((file) => {
              const isSelected = selectedFile?.id === file.id;
              return (
                <button
                  key={file.id}
                  type="button"
                  onClick={() => setActiveFileId(subject.id, file.id)}
                  aria-pressed={isSelected}
                  className={cn(
                    "inline-flex max-w-full items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors outline-hidden focus-visible:ring-2 focus-visible:ring-ring",
                    isSelected
                      ? "border-primary bg-primary text-primary-foreground"
                      : "bg-card hover:bg-accent",
                  )}
                >
                  <span className="max-w-44 truncate" title={file.fileName}>
                    {file.fileName}
                  </span>
                  <span
                    className={cn(
                      "rounded-full px-1.5 py-0.5 text-[10px] font-bold",
                      file.isGenerated
                        ? isSelected
                          ? "bg-primary-foreground/20 text-primary-foreground"
                          : "bg-success/15 text-success"
                        : isSelected
                          ? "bg-primary-foreground/20 text-primary-foreground"
                          : "bg-warning/15 text-warning",
                    )}
                  >
                    {file.isGenerated ? "Generated" : "New"}
                  </span>
                </button>
              );
            })}
          </div>

          {selectedFile && !selectedFile.isGenerated ? (
            <Card className="animate-card-rise p-6 text-center">
              <EmptyStateIllustration variant="sparkles" className="mb-1" />
              <p className="mt-2 font-bold">{selectedFile.fileName} is still New</p>
              <p className="mt-1 text-sm text-muted-foreground">
                Click &ldquo;Generate Study Material&rdquo; above to generate topics, a study guide,
                expected questions, quiz, and flashcards for this file. Already-generated files will
                not be regenerated.
              </p>
            </Card>
          ) : activeHasMaterial ? (
            <Card className="p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-bold">
                    {selectedFile ? selectedFile.fileName : "Combined View (All Generated Files)"}
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    {selectedFile
                      ? "Loaded from saved study material (no new AI call)."
                      : generatedFiles.length > 0
                        ? `Merged from ${generatedFiles.length} generated file${generatedFiles.length === 1 ? "" : "s"} without duplicate topics.`
                        : "Showing your saved study material."}
                  </p>
                </div>
                <FileStatusBadge generated />
              </div>

              <div className="mt-4 flex flex-wrap gap-1.5 border-b pb-3" role="tablist">
                {(
                  [
                    { key: "topics", label: "Important Topics", count: activeTopics.length },
                    { key: "guide", label: "Study Guide", count: activeGuide.length },
                    {
                      key: "questions",
                      label: "Expected Questions",
                      count: activeQuestions.length,
                    },
                    { key: "quiz", label: "Quiz", count: activeQuiz.length },
                    { key: "flashcards", label: "Flashcards", count: activeFlashcards.length },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    role="tab"
                    aria-selected={materialTab === tab.key}
                    onClick={() => setMaterialTab(tab.key)}
                    className={cn(
                      "rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors outline-hidden focus-visible:ring-2 focus-visible:ring-ring",
                      materialTab === tab.key
                        ? "bg-accent text-accent-foreground"
                        : "text-muted-foreground hover:bg-muted hover:text-foreground",
                    )}
                  >
                    {tab.label} ({tab.count})
                  </button>
                ))}
              </div>

              <div key={materialTab} className="animate-fade-in mt-4 max-h-96 space-y-2.5 overflow-y-auto pr-1">
                {materialTab === "topics" ? (
                  activeTopics.length === 0 ? (
                    <p className="text-sm text-muted-foreground">No topics saved yet.</p>
                  ) : (
                    activeTopics.map((topic) => (
                      <div key={topic.id} className="rounded-xl border bg-muted/30 p-3.5">
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-sm font-semibold">{topic.title}</p>
                          <PriorityBadge priority={topic.priority} />
                        </div>
                        <p className="mt-1 text-xs text-muted-foreground">{topic.summary}</p>
                      </div>
                    ))
                  )
                ) : null}

                {materialTab === "guide" ? (
                  activeGuide.length === 0 ? (
                    <p className="text-sm text-muted-foreground">No study guide items saved yet.</p>
                  ) : (
                    activeGuide.map((item, idx) => (
                      <div key={item.topicId} className="rounded-xl border bg-muted/30 p-3.5">
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-sm font-semibold">
                            {idx + 1}. {item.title}
                          </p>
                          <PriorityBadge priority={item.priority} />
                        </div>
                        <p className="mt-1 text-xs text-muted-foreground">{item.summary}</p>
                      </div>
                    ))
                  )
                ) : null}

                {materialTab === "questions" ? (
                  activeQuestions.length === 0 ? (
                    <p className="text-sm text-muted-foreground">
                      No expected questions saved yet.
                    </p>
                  ) : (
                    activeQuestions.map((q, idx) => (
                      <div key={q.id} className="rounded-xl border bg-muted/30 p-3.5">
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-sm font-medium">
                            {idx + 1}. {q.question}
                          </p>
                          <PriorityBadge priority={q.priority} />
                        </div>
                        <p className="mt-1 text-xs text-muted-foreground">
                          {q.topicTitle} · {q.type} · {q.marks} marks
                        </p>
                      </div>
                    ))
                  )
                ) : null}

                {materialTab === "quiz" ? (
                  activeQuiz.length === 0 ? (
                    <p className="text-sm text-muted-foreground">
                      No saved quiz questions yet for this view. Open the Quiz page to generate one.
                    </p>
                  ) : (
                    activeQuiz.map((q, idx) => (
                      <div key={q.id} className="rounded-xl border bg-muted/30 p-3.5">
                        <p className="text-sm font-medium">
                          {idx + 1}. {q.question}
                        </p>
                        <p className="mt-1 text-xs text-muted-foreground">{q.topicTitle}</p>
                      </div>
                    ))
                  )
                ) : null}

                {materialTab === "flashcards" ? (
                  activeFlashcards.length === 0 ? (
                    <p className="text-sm text-muted-foreground">
                      No saved flashcards yet for this view. Open Flashcards to generate some.
                    </p>
                  ) : (
                    <div className="grid gap-2.5 sm:grid-cols-2">
                      {activeFlashcards.map((card) => (
                        <div key={card.id} className="rounded-xl border bg-muted/30 p-3.5">
                          <div className="flex items-start justify-between gap-2">
                            <p className="text-xs font-semibold">{card.front}</p>
                            <PriorityBadge priority={card.priority} />
                          </div>
                          <p className="mt-1.5 text-xs text-muted-foreground">{card.back}</p>
                        </div>
                      ))}
                    </div>
                  )
                ) : null}
              </div>
            </Card>
          ) : null}
        </section>
      ) : null}

      {/* Study pages */}
      {hasCombinedMaterial || activeHasMaterial ? (
        <section className="mt-8">
          <h2 className="mb-3 text-lg font-bold">
            Study Tools
            {selectedFile && selectedFile.isGenerated ? (
              <span className="ml-2 text-xs font-medium text-muted-foreground">
                ({selectedFile.fileName})
              </span>
            ) : null}
          </h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {STUDY_TOOLS.map((tool, idx) => (
              <Link
                key={tool.to}
                to={tool.to}
                onClick={() => setCurrentSubjectId(subject.id)}
                style={{ animationDelay: `${Math.min(idx * 50, 260)}ms` }}
                className={cn(
                  "group/tool study-card-lift animate-card-rise flex items-center gap-3.5 rounded-2xl border bg-card p-4 shadow-card",
                  "hover:border-primary/55 hover:bg-accent/35 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring",
                )}
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent text-primary ring-1 ring-primary/15 transition-transform duration-200 group-hover/tool:scale-105 group-hover/tool:-rotate-3">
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
