import { Link } from "@tanstack/react-router";
import { FileUp } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export function EmptySubjectState({
  title = "No syllabus analyzed yet",
  description = "Upload a syllabus PDF on the Dashboard and click Generate Study Material to unlock this page.",
}: {
  title?: string;
  description?: string;
}) {
  return (
    <Card className="flex flex-col items-center justify-center p-8 text-center sm:p-12">
      <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-accent text-accent-foreground">
        <FileUp className="h-6 w-6" />
      </span>
      <h2 className="mt-4 text-lg font-bold">{title}</h2>
      <p className="mt-1 max-w-md text-sm text-muted-foreground">{description}</p>
      <Button asChild className="mt-5">
        <Link to="/dashboard">Go to Dashboard</Link>
      </Button>
    </Card>
  );
}
