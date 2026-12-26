import { cn } from "@/lib/utils";

export function LogoMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 32 32"
      className={cn("h-9 w-9 shrink-0 transition-transform duration-200 group-hover/logo:scale-105", className)}
      aria-hidden="true"
    >
      <rect width="32" height="32" rx="9" className="fill-primary" />
      <path
        d="M16 12.2c-2-1.6-4.6-2-7.5-2v12c2.9 0 5.5.4 7.5 2 2-1.6 4.6-2 7.5-2v-12c-2.9 0-5.5.4-7.5 2z"
        fill="none"
        strokeWidth="1.8"
        strokeLinejoin="round"
        className="stroke-primary-foreground"
      />
      <path
        d="M16 12.2v12"
        strokeWidth="1.8"
        strokeLinecap="round"
        className="stroke-primary-foreground"
      />
      <path
        d="M16 3.8l.7 1.6 1.6.7-1.6.7-.7 1.6-.7-1.6-1.6-.7 1.6-.7z"
        className="study-logo-spark fill-highlight"
      />
    </svg>
  );
}

export function Logo({ className }: { className?: string }) {
  return (
    <div className={cn("group/logo flex min-w-0 items-center gap-2.5", className)}>
      <LogoMark />
      <div className="min-w-0 leading-tight">
        <p className="truncate text-sm font-bold text-foreground">Smart Study</p>
        <p className="truncate text-xs font-medium text-muted-foreground">Material AI</p>
      </div>
    </div>
  );
}
