import { cn } from "@/lib/utils";
import type { Priority } from "@/lib/study-data";

const STYLES: Record<Priority, string> = {
  High: "bg-destructive/10 text-destructive",
  Medium: "bg-warning/15 text-warning",
  Low: "bg-success/15 text-success",
};

export function PriorityBadge({ priority, className }: { priority: Priority; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-xs font-semibold",
        STYLES[priority],
        className,
      )}
    >
      {priority}
    </span>
  );
}
