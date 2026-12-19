import { createFileRoute } from "@tanstack/react-router";
import { Download, Eye, FileText, Upload } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { PageHeader } from "@/components/page-header";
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
import { pageHead } from "@/lib/seo";
import { getTopics, paperText, samplePapers, type Paper } from "@/lib/study-data";

export const Route = createFileRoute("/_study/papers")({
  head: () =>
    pageHead("Previous Year Question Papers", "View and download past question papers year by year."),
  component: PapersPage,
});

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

function PapersPage() {
  const { currentSubject } = useStudy();
  const topics = getTopics(currentSubject);
  const papers = samplePapers(currentSubject);
  const years = [...new Set(papers.map((paper) => paper.year))];
  const [viewing, setViewing] = useState<Paper | null>(null);
  const [uploads, setUploads] = useState<{ subjectId: string; name: string }[]>([]);
  const fileInput = useRef<HTMLInputElement>(null);
  const mine = uploads.filter((upload) => upload.subjectId === currentSubject.id);

  return (
    <div>
      <PageHeader
        title="Previous Year Question Papers"
        description={`Past papers for ${currentSubject.name}, newest first.`}
        action={
          <>
            <Button onClick={() => fileInput.current?.click()}>
              <Upload className="h-4 w-4" /> Upload a paper
            </Button>
            <input
              ref={fileInput}
              type="file"
              accept=".pdf,application/pdf"
              className="sr-only"
              aria-label="Choose a question paper to upload"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (!file) return;
                setUploads((prev) => [{ subjectId: currentSubject.id, name: file.name }, ...prev]);
                toast.success(`${file.name} added`);
                event.target.value = "";
              }}
            />
          </>
        }
      />

      {mine.length > 0 ? (
        <section className="mb-6">
          <h2 className="mb-2 text-sm font-bold uppercase tracking-wide text-muted-foreground">
            Uploaded by you
          </h2>
          <div className="space-y-3">
            {mine.map((upload, i) => (
              <Card key={`${upload.name}-${i}`} className="flex items-center gap-3 p-4">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent text-accent-foreground">
                  <FileText className="h-5 w-5" />
                </span>
                <p className="min-w-0 flex-1 truncate font-semibold">{upload.name}</p>
              </Card>
            ))}
          </div>
        </section>
      ) : null}

      <div className="space-y-6">
        {years.map((year) => (
          <section key={year}>
            <h2 className="mb-2 text-sm font-bold uppercase tracking-wide text-muted-foreground">
              {year}
            </h2>
            <div className="space-y-3">
              {papers
                .filter((paper) => paper.year === year)
                .map((paper) => (
                  <Card
                    key={paper.id}
                    className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center"
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-3">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent text-accent-foreground">
                        <FileText className="h-5 w-5" />
                      </span>
                      <div className="min-w-0">
                        <p className="truncate font-semibold">{paper.title}</p>
                        <p className="text-sm text-muted-foreground">
                          {paper.session} {paper.year} · {paper.marks} marks · 3 hours
                        </p>
                      </div>
                    </div>
                    <div className="flex shrink-0 gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setViewing(paper)}
                        aria-label={`View ${paper.session} ${paper.year} paper`}
                      >
                        <Eye className="h-4 w-4" /> View
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        aria-label={`Download ${paper.session} ${paper.year} paper`}
                        onClick={() =>
                          download(
                            `${currentSubject.name}-${paper.year}-${paper.session.replace("/", "-")}.txt`,
                            paperText(paper, topics),
                          )
                        }
                      >
                        <Download className="h-4 w-4" /> Download
                      </Button>
                    </div>
                  </Card>
                ))}
            </div>
          </section>
        ))}
      </div>

      <Dialog open={viewing !== null} onOpenChange={(open) => !open && setViewing(null)}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
          {viewing ? (
            <>
              <DialogHeader>
                <DialogTitle>{viewing.title}</DialogTitle>
                <DialogDescription>
                  {viewing.session} {viewing.year} · Maximum marks: {viewing.marks} · Time: 3 hours
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-5 text-sm">
                <div>
                  <h3 className="mb-2 font-bold">Part A (2 marks each)</h3>
                  <ol className="list-decimal space-y-1.5 pl-5">
                    {topics.map((topic) => (
                      <li key={topic.id}>{topic.question}</li>
                    ))}
                  </ol>
                </div>
                <div>
                  <h3 className="mb-2 font-bold">Part B (13 marks each)</h3>
                  <ol className="list-decimal space-y-1.5 pl-5" start={topics.length + 1}>
                    {topics.map((topic) => (
                      <li key={topic.id}>Explain {topic.title} with a suitable example.</li>
                    ))}
                  </ol>
                </div>
              </div>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
