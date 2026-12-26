import { Link, createFileRoute } from "@tanstack/react-router";
import {
  AlertCircle,
  Download,
  Eye,
  FileText,
  Loader2,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import { useRef, useState, type ChangeEvent } from "react";
import { toast } from "sonner";

import { PageHeader } from "@/components/page-header";
import { PriorityBadge } from "@/components/priority-badge";
import { EmptyStateIllustration } from "@/components/study-animations";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useStudy } from "@/context/study-context";
import { errorMessage, uploadPdf } from "@/lib/api";
import { pageHead } from "@/lib/seo";
import { sortByPriority, type UploadedPaper } from "@/lib/study-data";

export const Route = createFileRoute("/_study/papers")({
  head: () =>
    pageHead(
      "Previous Year Question Papers",
      "Upload past question papers and review AI-generated expected exam questions.",
    ),
  component: PapersPage,
});

const MAX_FILE_BYTES = 10 * 1024 * 1024;

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function PapersPage() {
  const {
    currentSubject,
    papers,
    addPaper,
    removePaper,
    activeFileIdBySubject,
    setActiveFileId,
  } = useStudy();
  const [viewing, setViewing] = useState<UploadedPaper | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);

  const subjectId = currentSubject?.id ?? "general";
  const activeFileId = currentSubject ? (activeFileIdBySubject[currentSubject.id] ?? null) : null;
  const activeFile =
    currentSubject && activeFileId
      ? (currentSubject.files ?? []).find((f) => f.id === activeFileId && f.isGenerated) ?? null
      : null;
  const subjectPapers = papers.filter((paper) => paper.subjectId === subjectId);
  const expectedQuestions = sortByPriority(
    activeFile ? (activeFile.expectedQuestions ?? []) : (currentSubject?.expectedQuestions ?? []),
  );

  const onUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    setError("");
    if (!file.name.toLowerCase().endsWith(".pdf")) {
      setError("Only PDF files (.pdf) are allowed.");
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setError("File is too large. Please upload a PDF smaller than 10 MB.");
      return;
    }

    setUploading(true);
    try {
      const result = await uploadPdf(file);
      await addPaper({
        id: result.id,
        subjectId,
        name: result.fileName,
        text: result.text,
        pageCount: result.pageCount,
        size: result.size,
        uploadedAt: new Date().toLocaleDateString(),
      });
      toast.success(`${result.fileName} uploaded`);
    } catch (err) {
      const msg = errorMessage(err, "Could not upload this PDF. Please try another file.");
      setError(msg);
      toast.error(msg);
    } finally {
      setUploading(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Previous Year Question Papers"
        description={
          currentSubject
            ? `Upload past papers for ${currentSubject.name} and review AI-generated expected questions.`
            : "Upload past question papers (PDF) and analyze a syllabus to see expected exam questions."
        }
        action={
          <div className="flex flex-wrap items-center gap-2">
            {currentSubject && activeFile ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setActiveFileId(currentSubject.id, null)}
              >
                Show all files
              </Button>
            ) : null}
            <Button onClick={() => fileInput.current?.click()} disabled={uploading}>
              {uploading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Upload className="h-4 w-4" />
              )}
              {uploading ? "Uploading…" : "Upload a paper"}
            </Button>
            <input
              ref={fileInput}
              type="file"
              accept=".pdf,application/pdf"
              className="sr-only"
              aria-label="Choose a question paper PDF to upload"
              onChange={(event) => {
                void onUpload(event);
              }}
            />
          </div>
        }
      />

      {error ? (
        <p
          role="alert"
          className="mb-5 flex items-start gap-2 rounded-xl bg-destructive/10 px-4 py-3 text-sm font-medium text-destructive"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </p>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold uppercase tracking-wide text-muted-foreground">
              Uploaded Papers ({subjectPapers.length})
            </h2>
          </div>

          {subjectPapers.length === 0 ? (
            <Card className="animate-card-rise flex flex-col items-center justify-center border-dashed border-primary/25 p-8 text-center">
              <EmptyStateIllustration variant="papers" />
              <p className="mt-3 font-bold">No papers uploaded yet</p>
              <p className="mt-1 max-w-xs text-sm text-muted-foreground">
                Click &ldquo;Upload a paper&rdquo; to add a previous year question paper PDF (max 10
                MB).
              </p>
            </Card>
          ) : (
            <div className="space-y-3">
              {subjectPapers.map((paper) => (
                <Card key={paper.id} className="study-card-lift animate-paper-fly-in flex flex-col gap-3 p-4">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent text-accent-foreground">
                      <FileText className="h-5 w-5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold">{paper.name}</p>
                      <p className="text-xs text-muted-foreground">
                        {paper.pageCount} page{paper.pageCount === 1 ? "" : "s"} ·{" "}
                        {formatSize(paper.size)} · Uploaded {paper.uploadedAt}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setViewing(paper)}
                      aria-label={`View ${paper.name}`}
                    >
                      <Eye className="h-4 w-4" /> View text
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => download(paper.name.replace(/\.pdf$/i, ".txt"), paper.text)}
                      aria-label={`Download ${paper.name} text`}
                    >
                      <Download className="h-4 w-4" /> Download
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                      onClick={() => {
                        void removePaper(paper.id)
                          .then(() => toast.success(`Removed ${paper.name}`))
                          .catch((err) =>
                            toast.error(errorMessage(err, `Could not remove ${paper.name}.`)),
                          );
                      }}
                      aria-label={`Remove ${paper.name}`}
                    >
                      <Trash2 className="h-4 w-4" /> Remove
                    </Button>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </section>

        <section className="space-y-3">
          <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-muted-foreground">
            <Sparkles className="h-4 w-4 text-primary" />
            AI Expected Exam Questions ({expectedQuestions.length})
          </h2>

          {expectedQuestions.length === 0 ? (
            <Card className="animate-card-rise flex flex-col items-center justify-center border-dashed border-primary/25 p-8 text-center">
              <EmptyStateIllustration variant="sparkles" />
              <p className="mt-3 font-bold">No expected questions yet</p>
              <p className="mt-1 max-w-xs text-sm text-muted-foreground">
                Upload your syllabus PDF on the Dashboard and click Generate Study Material to see
                likely exam questions here.
              </p>
              <Button asChild size="sm" className="mt-4">
                <Link to="/dashboard">Go to Dashboard</Link>
              </Button>
            </Card>
          ) : (
            <div className="space-y-3">
              {expectedQuestions.map((item, i) => (
                <Card
                  key={item.id}
                  style={{ animationDelay: `${Math.min(i * 45, 280)}ms` }}
                  className="study-card-lift animate-card-rise p-4"
                >
                  <div className="flex items-start justify-between gap-3">
                    <p className="text-sm font-semibold leading-snug">
                      <span className="text-muted-foreground">{i + 1}.</span> {item.question}
                    </p>
                    <PriorityBadge priority={item.priority} />
                  </div>
                  <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    <span className="rounded-full bg-muted px-2.5 py-0.5 font-medium">
                      {item.topicTitle}
                    </span>
                    <span>{item.type}</span>
                    <span>· {item.marks} marks</span>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </section>
      </div>

      <Dialog open={viewing !== null} onOpenChange={(open) => !open && setViewing(null)}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
          {viewing ? (
            <>
              <DialogHeader>
                <DialogTitle className="truncate">{viewing.name}</DialogTitle>
                <DialogDescription>
                  Extracted text · {viewing.pageCount} page{viewing.pageCount === 1 ? "" : "s"} ·{" "}
                  {formatSize(viewing.size)}
                </DialogDescription>
              </DialogHeader>
              <pre className="whitespace-pre-wrap rounded-xl bg-muted p-4 font-sans text-sm leading-relaxed">
                {viewing.text}
              </pre>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
