import { cn } from "@/lib/utils";
import type { Priority } from "@/lib/study-data";

const STYLES: Record<Priority, string> = {
  High: "bg-destructive/12 text-destructive ring-1 ring-destructive/20",
  Medium: "bg-highlight/14 text-highlight-foreground ring-1 ring-highlight/30",
  Low: "bg-success/12 text-success ring-1 ring-success/20",
};

const DOTS: Record<Priority, string> = {
  High: "bg-destructive",
  Medium: "bg-highlight",
  Low: "bg-success",
};

export function PriorityBadge({ priority, className }: { priority: Priority; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-bold",
        STYLES[priority],
        className,
      )}
    >
      <span className={cn("h-1.5 w-1.5 rounded-full", DOTS[priority])} aria-hidden="true" />
      {priority}
    </span>
  );
}
