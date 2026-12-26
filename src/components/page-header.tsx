import type { ReactNode } from "react";

export function PageHeader({
  title,
  description,
  action,
  accentBar = false,
}: {
  title: string;
  description: string;
  action?: ReactNode;
  accentBar?: boolean;
}) {
  return (
    <div className="animate-page-enter mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">{title}</h1>
        {accentBar ? (
          <div
            aria-hidden="true"
            className="animate-underline-draw mt-2 h-1 w-14 rounded-full bg-highlight"
          />
        ) : null}
        <p className="mt-1.5 text-sm text-muted-foreground sm:text-base">{description}</p>
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}
