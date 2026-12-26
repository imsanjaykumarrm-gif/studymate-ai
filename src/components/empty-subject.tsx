import { Link } from "@tanstack/react-router";

import { EmptyStateIllustration } from "@/components/study-animations";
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
    <Card className="animate-card-rise flex flex-col items-center justify-center border-dashed border-primary/25 p-8 text-center sm:p-12">
      <EmptyStateIllustration variant="book" />
      <h2 className="mt-4 text-xl font-bold">{title}</h2>
      <p className="mt-1.5 max-w-md text-sm text-muted-foreground sm:text-base">{description}</p>
      <Button asChild className="mt-5">
        <Link to="/dashboard">Go to Dashboard</Link>
      </Button>
    </Card>
  );
}
