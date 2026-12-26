import { useEffect, useRef, useState, type ReactNode } from "react";

import { cn } from "@/lib/utils";

/**
 * Returns true when the user has enabled "Reduce motion" in their OS/browser.
 * SSR-safe: defaults to false until mounted on the client.
 */
export function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduced(query.matches);
    const handler = (event: MediaQueryListEvent) => setReduced(event.matches);
    if (query.addEventListener) {
      query.addEventListener("change", handler);
      return () => query.removeEventListener("change", handler);
    }
    query.addListener(handler);
    return () => query.removeListener(handler);
  }, []);

  return reduced;
}

/**
 * Login page hero illustration: an open book with turning pages,
 * plus gently floating pencil and graduation cap.
 */
export function LoginHeroIllustration({
  className,
  variant = "hero",
}: {
  className?: string;
  variant?: "hero" | "compact";
}) {
  const isCompact = variant === "compact";

  return (
    <div
      className={cn(
        "relative select-none pointer-events-none",
        isCompact ? "mx-auto w-full max-w-[230px]" : "mx-auto w-full max-w-[340px]",
        className,
      )}
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 360 230"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="h-auto w-full overflow-visible"
      >
        {/* Soft ambient halo behind book */}
        <ellipse
          cx="180"
          cy="158"
          rx="116"
          ry="28"
          className="fill-primary-foreground/10 study-halo"
        />

        {/* Small warm amber sparkles */}
        <g className="study-twinkle-a">
          <path
            d="M84 96l2.4 5.6 5.6 2.4-5.6 2.4-2.4 5.6-2.4-5.6-5.6-2.4 5.6-2.4z"
            className="fill-highlight-soft"
          />
        </g>
        <g className="study-twinkle-b">
          <path
            d="M276 88l2 4.6 4.6 2-4.6 2-2 4.6-2-4.6-4.6-2 4.6-2z"
            className="fill-highlight-soft"
          />
        </g>
        <circle cx="136" cy="52" r="3" className="fill-highlight-soft/80 study-twinkle-b" />
        <circle cx="228" cy="46" r="2.5" className="fill-primary-foreground/60 study-twinkle-a" />

        {/* Gently floating graduation cap (top-left) */}
        <g className="study-float-cap">
          <g transform="translate(52, 22) rotate(-10)">
            {/* Cap base */}
            <path
              d="M22 30v13c0 5 11 9 20 9s20-4 20-9V30"
              className="fill-primary-dark stroke-primary-foreground/85"
              strokeWidth="2.2"
              strokeLinejoin="round"
            />
            {/* Cap top board */}
            <path
              d="M42 12L4 28l38 15 38-15L42 12z"
              className="fill-primary-foreground/95 stroke-primary-foreground"
              strokeWidth="2"
              strokeLinejoin="round"
            />
            {/* Amber button & tassel */}
            <circle cx="42" cy="28" r="3" className="fill-highlight" />
            <path
              d="M42 28c14 2 22 7 23 19"
              className="stroke-highlight"
              strokeWidth="2.4"
              strokeLinecap="round"
              fill="none"
            />
            <path
              d="M65 47l-3.5 9h7L65 47z"
              className="fill-highlight"
            />
          </g>
        </g>

        {/* Gently floating pencil (top-right) */}
        <g className="study-float-pencil">
          <g transform="translate(262, 18) rotate(32)">
            {/* Eraser */}
            <rect x="0" y="0" width="14" height="12" rx="3" className="fill-highlight-soft" />
            {/* Ferrule */}
            <rect x="0" y="10" width="14" height="7" className="fill-primary-foreground/80" />
            {/* Body */}
            <rect x="0" y="17" width="14" height="44" className="fill-highlight" />
            <rect x="4.5" y="17" width="5" height="44" className="fill-highlight-soft/35" />
            {/* Sharpened wood tip */}
            <path d="M0 61l7 16 7-16H0z" className="fill-cream-surface" />
            {/* Graphite tip */}
            <path d="M4.8 72l2.2 5 2.2-5H4.8z" className="fill-primary-dark" />
          </g>
        </g>

        {/* Open Book Base / Cover */}
        <g transform="translate(68, 108)">
          {/* Shadow */}
          <ellipse cx="112" cy="96" rx="102" ry="12" className="fill-black/20" />
          {/* Hard cover back */}
          <path
            d="M8 22c34-10 72-8 104 8 32-16 70-18 104-8l6 68c-36-10-76-8-110 8-34-16-74-18-110-8l6-68z"
            className="fill-highlight/90"
          />
          {/* Book spine notch */}
          <path
            d="M104 94c5 3 11 3 16 0"
            className="stroke-primary-dark/60"
            strokeWidth="3"
            strokeLinecap="round"
          />

          {/* Left static page stack */}
          <path
            d="M14 14c34-9 69-6 98 11v63c-29-16-64-19-98-10V14z"
            className="fill-cream-surface stroke-primary-dark/15"
            strokeWidth="1.5"
          />
          {/* Left page lines */}
          <g className="stroke-primary/30" strokeWidth="2.4" strokeLinecap="round">
            <path d="M30 32c20-3 42-2 64 7" />
            <path d="M30 44c20-3 42-2 64 7" />
            <path d="M30 56c16-2 33-2 50 4" />
            <path d="M30 68c19-3 38-2 58 6" />
          </g>
          {/* Left amber bookmark dot */}
          <rect x="28" y="18" width="18" height="4" rx="2" className="fill-highlight/80" />

          {/* Right static page stack */}
          <path
            d="M210 14c-34-9-69-6-98 11v63c29-16 64-19 98-10V14z"
            className="fill-cream-surface stroke-primary-dark/15"
            strokeWidth="1.5"
          />
          {/* Right page lines */}
          <g className="stroke-primary/25" strokeWidth="2.4" strokeLinecap="round">
            <path d="M130 39c22-9 44-10 64-7" />
            <path d="M130 51c22-9 44-10 64-7" />
            <path d="M130 63c18-7 36-8 54-6" />
            <path d="M130 75c14-5 28-6 42-4" />
          </g>

          {/* Animated turning page 1 */}
          <g className="study-turning-page-1" style={{ transformOrigin: "112px 56px" }}>
            <path
              d="M112 25c29-17 64-20 98-11v64c-34-9-69-6-98 10V25z"
              className="fill-white stroke-primary-dark/15"
              strokeWidth="1.5"
            />
            <g className="stroke-primary/25" strokeWidth="2.2" strokeLinecap="round">
              <path d="M128 38c20-8 40-9 62-6" />
              <path d="M128 50c18-7 36-8 55-5" />
              <path d="M128 62c16-6 31-7 48-4" />
            </g>
          </g>

          {/* Animated turning page 2 (slightly delayed) */}
          <g className="study-turning-page-2" style={{ transformOrigin: "112px 56px" }}>
            <path
              d="M112 25c29-17 64-20 98-11v64c-34-9-69-6-98 10V25z"
              className="fill-cream-surface stroke-primary-dark/15"
              strokeWidth="1.5"
            />
            <g className="stroke-highlight/55" strokeWidth="2.2" strokeLinecap="round">
              <path d="M128 40c18-7 36-8 52-6" />
            </g>
            <g className="stroke-primary/25" strokeWidth="2.2" strokeLinecap="round">
              <path d="M128 52c20-8 40-9 60-6" />
              <path d="M128 64c15-5 30-6 44-4" />
            </g>
          </g>

          {/* Center binding highlight */}
          <path
            d="M112 25v63"
            className="stroke-primary-dark/25"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
          {/* Ribbon bookmark peeking out */}
          <path
            d="M107 82v19l5-4 5 4V82"
            className="fill-highlight"
          />
        </g>
      </svg>
    </div>
  );
}

/**
 * Small animated book icon for subject cards on the Dashboard.
 * Gently opens its pages when its parent `.group` card is hovered.
 */
export function AnimatedBookIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 28 28"
      fill="none"
      className={cn("h-5 w-5 shrink-0 overflow-visible", className)}
      aria-hidden="true"
    >
      {/* Left cover & page */}
      <g className="study-mini-book-left" style={{ transformOrigin: "14px 16px" }}>
        <path
          d="M14 9.5C11.4 7.8 8.2 7.2 4.5 7.5v13.2c3.7-.3 6.9.3 9.5 2V9.5z"
          className="fill-card stroke-current"
          strokeWidth="1.9"
          strokeLinejoin="round"
        />
        <path
          d="M7.5 12h4M7.5 15.3h3.2"
          className="stroke-current/55"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
      </g>
      {/* Right cover & page */}
      <g className="study-mini-book-right" style={{ transformOrigin: "14px 16px" }}>
        <path
          d="M14 9.5c2.6-1.7 5.8-2.3 9.5-2v13.2c-3.7-.3-6.9.3-9.5 2V9.5z"
          className="fill-card stroke-current"
          strokeWidth="1.9"
          strokeLinejoin="round"
        />
        <path
          d="M16.5 12h4M16.5 15.3h3.2"
          className="stroke-current/55"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
      </g>
      {/* Tiny amber bookmark notch at top of spine */}
      <path d="M14 9.5v13.2" className="stroke-current" strokeWidth="1.9" strokeLinecap="round" />
      <circle cx="14" cy="6" r="1.6" className="fill-highlight study-mini-book-dot" />
    </svg>
  );
}

/**
 * Book-reading animation shown during AI generation (Subject, Quiz, Flashcards).
 */
export function BookReadingLoader({
  title,
  subtitle,
  compact = false,
  className,
}: {
  title: string;
  subtitle?: string;
  compact?: boolean;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center text-center",
        compact ? "gap-3 py-2" : "gap-4 py-4",
        className,
      )}
      role="status"
      aria-live="polite"
    >
      <svg
        viewBox="0 0 180 110"
        fill="none"
        className={cn(compact ? "h-20 w-auto" : "h-28 w-auto", "overflow-visible")}
        aria-hidden="true"
      >
        {/* Amber floating reading sparkles */}
        <path
          d="M44 26l1.8 4.2 4.2 1.8-4.2 1.8-1.8 4.2-1.8-4.2-4.2-1.8 4.2-1.8z"
          className="fill-highlight study-twinkle-a"
        />
        <path
          d="M138 22l1.6 3.6 3.6 1.6-3.6 1.6-1.6 3.6-1.6-3.6-3.6-1.6 3.6-1.6z"
          className="fill-highlight study-twinkle-b"
        />
        <circle cx="90" cy="18" r="2.5" className="fill-primary/70 study-twinkle-a" />

        {/* Soft glow under book */}
        <ellipse cx="90" cy="92" rx="64" ry="10" className="fill-primary/10" />

        {/* Book cover */}
        <path
          d="M24 38c20-6 44-5 66 5 22-10 46-11 66-5l4 45c-22-6-48-5-70 6-22-11-48-12-70-6l4-45z"
          className="fill-primary"
        />

        {/* Left page */}
        <path
          d="M29 33c20-5 42-3 61 8v41c-19-10-41-12-61-6V33z"
          className="fill-card stroke-border"
          strokeWidth="1.5"
        />
        <g className="stroke-primary/35" strokeWidth="2.4" strokeLinecap="round">
          <path d="M40 46c12-2 25-1 38 4" />
          <path d="M40 55c12-2 25-1 38 4" />
          <path d="M40 64c10-1 20-1 30 3" />
        </g>

        {/* Right page */}
        <path
          d="M151 33c-20-5-42-3-61 8v41c19-10 41-12 61-6V33z"
          className="fill-card stroke-border"
          strokeWidth="1.5"
        />
        <g className="stroke-primary/35" strokeWidth="2.4" strokeLinecap="round">
          <path d="M102 50c13-5 26-6 38-4" />
          <path d="M102 59c13-5 26-6 38-4" />
          <path d="M102 68c10-4 20-4 29-3" />
        </g>

        {/* Turning reading page */}
        <g className="study-turning-page-fast" style={{ transformOrigin: "90px 61px" }}>
          <path
            d="M90 41c19-11 41-13 61-8v43c-20-6-42-4-61 6V41z"
            className="fill-card stroke-primary/25"
            strokeWidth="1.4"
          />
          <path
            d="M102 51c12-5 24-6 36-4"
            className="stroke-highlight/70"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          <path
            d="M102 60c11-4 22-5 32-3"
            className="stroke-primary/30"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
        </g>

        {/* Spine & ribbon */}
        <path d="M90 41v41" className="stroke-primary/40" strokeWidth="2" strokeLinecap="round" />
        <path d="M87 79v14l3-2.5 3 2.5V79" className="fill-highlight" />
      </svg>

      <div className="space-y-1">
        <p className="font-bold text-foreground">{title}</p>
        {subtitle ? <p className="max-w-md text-sm text-muted-foreground">{subtitle}</p> : null}
      </div>

      {/* Smooth indeterminate reading progress bar */}
      <div
        className="relative h-1.5 w-48 overflow-hidden rounded-full bg-primary/15"
        aria-hidden="true"
      >
        <div className="study-reading-bar h-full w-2/5 rounded-full bg-primary" />
      </div>
    </div>
  );
}

/**
 * Animated SVG checkmark tick with stroke-draw reveal.
 */
export function AnimatedTick({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={cn("h-4 w-4 shrink-0", className)}
      aria-hidden="true"
    >
      <circle
        cx="12"
        cy="12"
        r="10"
        className="stroke-current/30"
        strokeWidth="2"
      />
      <path
        d="M7.5 12.5l3 3 6-6.5"
        className="stroke-current study-tick-path"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/**
 * Small, calm celebration sparkle burst for newly completed topics.
 * Non-flashing, pointer-events-none, fades out gracefully.
 */
export function CelebrationBurst({ active, className }: { active: boolean; className?: string }) {
  if (!active) return null;

  const particles = [
    { x: -18, y: -14, color: "bg-highlight", size: "h-1.5 w-1.5" },
    { x: 18, y: -16, color: "bg-primary", size: "h-1.5 w-1.5" },
    { x: -24, y: 2, color: "bg-success", size: "h-1.5 w-1.5" },
    { x: 24, y: 0, color: "bg-highlight", size: "h-2 w-2" },
    { x: -10, y: -22, color: "bg-primary", size: "h-1.5 w-1.5" },
    { x: 12, y: 14, color: "bg-success", size: "h-1.5 w-1.5" },
    { x: -12, y: 16, color: "bg-highlight", size: "h-1.5 w-1.5" },
  ];

  return (
    <span
      aria-hidden="true"
      className={cn("pointer-events-none absolute inset-0 overflow-visible", className)}
    >
      {particles.map((p, idx) => (
        <span
          key={idx}
          className={cn(
            "study-celebrate-dot absolute left-2 top-1/2 rounded-full",
            p.color,
            p.size,
          )}
          style={{
            // Custom CSS properties drive each dot's gentle outward drift
            ["--burst-x" as string]: `${p.x}px`,
            ["--burst-y" as string]: `${p.y}px`,
            animationDelay: `${idx * 30}ms`,
          }}
        />
      ))}
    </span>
  );
}

/**
 * Slides cards in gently as you scroll down the page.
 * Above-the-fold items remain visible immediately (no flash).
 */
export function ScrollReveal({
  children,
  className,
  delay = 0,
}: {
  children: ReactNode;
  className?: string;
  delay?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<"idle" | "hidden" | "visible">("idle");

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof window === "undefined") return;

    const prefersReduced =
      window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (prefersReduced || typeof IntersectionObserver === "undefined") {
      setState("visible");
      return;
    }

    const rect = el.getBoundingClientRect();
    const inViewNow = rect.top < window.innerHeight * 0.96;
    if (inViewNow) {
      setState("visible");
      return;
    }

    setState("hidden");
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setState("visible");
            observer.disconnect();
            break;
          }
        }
      },
      { threshold: 0.08, rootMargin: "0px 0px -24px 0px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      className={cn(
        "study-scroll-reveal",
        state === "hidden" && "study-scroll-hidden",
        state === "visible" && "study-scroll-visible",
        className,
      )}
      style={delay > 0 ? { transitionDelay: `${Math.min(delay, 320)}ms`, animationDelay: `${Math.min(delay, 320)}ms` } : undefined}
    >
      {children}
    </div>
  );
}

/**
 * Smoothly counts an integer up to `value` on mount or when `value` changes.
 * Immediately renders the final value when prefers-reduced-motion is enabled.
 */
export function CountUp({
  value,
  duration = 700,
  suffix = "",
  prefix = "",
  className,
}: {
  value: number;
  duration?: number;
  suffix?: string;
  prefix?: string;
  className?: string;
}) {
  const reduced = usePrefersReducedMotion();
  const [display, setDisplay] = useState(value);
  const previousRef = useRef(0);

  useEffect(() => {
    if (reduced || typeof window === "undefined" || typeof requestAnimationFrame === "undefined") {
      setDisplay(value);
      previousRef.current = value;
      return;
    }

    const startValue = previousRef.current;
    const diff = value - startValue;
    if (diff === 0) {
      setDisplay(value);
      return;
    }

    const startTime = performance.now();
    let frameId = 0;

    const tick = (now: number) => {
      const elapsed = now - startTime;
      const progress = Math.min(elapsed / duration, 1);
      // Ease out cubic
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(Math.round(startValue + diff * eased));
      if (progress < 1) {
        frameId = requestAnimationFrame(tick);
      } else {
        previousRef.current = value;
      }
    };

    frameId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frameId);
  }, [value, duration, reduced]);

  return (
    <span className={cn("tabular-nums", className)}>
      {prefix}
      {display}
      {suffix}
    </span>
  );
}

/**
 * Gentle three-dot typing indicator for AI Chat.
 */
export function TypingDots({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5", className)} aria-hidden="true">
      <span className="study-typing-dot h-2 w-2 rounded-full bg-primary" style={{ animationDelay: "0ms" }} />
      <span className="study-typing-dot h-2 w-2 rounded-full bg-highlight" style={{ animationDelay: "160ms" }} />
      <span className="study-typing-dot h-2 w-2 rounded-full bg-primary" style={{ animationDelay: "320ms" }} />
    </span>
  );
}

/**
 * Friendly animated SVG illustrations for empty states across all pages.
 */
export function EmptyStateIllustration({
  variant = "book",
  className,
}: {
  variant?: "book" | "papers" | "quiz" | "flashcards" | "chat" | "sparkles";
  className?: string;
}) {
  return (
    <div
      className={cn("mx-auto flex items-center justify-center select-none pointer-events-none", className)}
      aria-hidden="true"
    >
      {variant === "papers" ? (
        <svg viewBox="0 0 88 72" fill="none" className="h-18 w-auto overflow-visible">
          <rect x="20" y="14" width="38" height="48" rx="6" className="fill-muted stroke-border" strokeWidth="2" />
          <g className="study-gentle-float">
            <rect x="30" y="8" width="38" height="48" rx="6" className="fill-card stroke-primary/60" strokeWidth="2" />
            <path d="M39 22h20M39 30h20M39 38h13" className="stroke-primary/45" strokeWidth="2.4" strokeLinecap="round" />
            <circle cx="62" cy="46" r="4" className="fill-highlight/85" />
          </g>
        </svg>
      ) : variant === "flashcards" ? (
        <svg viewBox="0 0 92 72" fill="none" className="h-18 w-auto overflow-visible">
          <g transform="rotate(-8 46 40)">
            <rect x="18" y="16" width="52" height="38" rx="8" className="fill-accent stroke-primary/35" strokeWidth="2" />
          </g>
          <g className="study-gentle-float">
            <rect x="22" y="14" width="52" height="38" rx="8" className="fill-card stroke-primary" strokeWidth="2" />
            <path d="M32 28h24M32 36h15" className="stroke-primary/50" strokeWidth="2.6" strokeLinecap="round" />
            <rect x="32" y="42" width="12" height="3" rx="1.5" className="fill-highlight" />
          </g>
          <path d="M78 12l1.4 3.2 3.2 1.4-3.2 1.4-1.4 3.2-1.4-3.2-3.2-1.4 3.2-1.4z" className="fill-highlight study-twinkle-a" />
        </svg>
      ) : variant === "quiz" ? (
        <svg viewBox="0 0 88 72" fill="none" className="h-18 w-auto overflow-visible">
          <g className="study-gentle-float">
            <rect x="18" y="10" width="52" height="52" rx="10" className="fill-card stroke-primary/70" strokeWidth="2" />
            <circle cx="31" cy="25" r="4" className="fill-primary/20 stroke-primary" strokeWidth="1.8" />
            <path d="M29.2 25l1.3 1.4 2.5-2.7" className="stroke-primary" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M40 25h20" className="stroke-primary/50" strokeWidth="2.4" strokeLinecap="round" />
            <circle cx="31" cy="38" r="4" className="fill-highlight/20 stroke-highlight" strokeWidth="1.8" />
            <path d="M40 38h16" className="stroke-muted-foreground/45" strokeWidth="2.4" strokeLinecap="round" />
            <circle cx="31" cy="50" r="4" className="fill-muted stroke-border" strokeWidth="1.8" />
            <path d="M40 50h12" className="stroke-muted-foreground/35" strokeWidth="2.4" strokeLinecap="round" />
          </g>
          <path d="M74 10l1.5 3.4 3.4 1.5-3.4 1.5-1.5 3.4-1.5-3.4-3.4-1.5 3.4-1.5z" className="fill-highlight study-twinkle-b" />
        </svg>
      ) : variant === "chat" ? (
        <svg viewBox="0 0 88 72" fill="none" className="h-18 w-auto overflow-visible">
          <g className="study-gentle-float">
            <path
              d="M16 24c0-6.6 5.4-12 12-12h32c6.6 0 12 5.4 12 12v18c0 6.6-5.4 12-12 12H36l-12 10V54c-4.5-1.8-8-6.4-8-12V24z"
              className="fill-card stroke-primary"
              strokeWidth="2.2"
              strokeLinejoin="round"
            />
            <circle cx="34" cy="33" r="3" className="fill-primary study-typing-dot" style={{ animationDelay: "0ms" }} />
            <circle cx="44" cy="33" r="3" className="fill-highlight study-typing-dot" style={{ animationDelay: "160ms" }} />
            <circle cx="54" cy="33" r="3" className="fill-primary study-typing-dot" style={{ animationDelay: "320ms" }} />
          </g>
          <path d="M74 10l1.4 3.2 3.2 1.4-3.2 1.4-1.4 3.2-1.4-3.2-3.2-1.4 3.2-1.4z" className="fill-highlight study-twinkle-a" />
        </svg>
      ) : variant === "sparkles" ? (
        <svg viewBox="0 0 88 72" fill="none" className="h-18 w-auto overflow-visible">
          <g className="study-gentle-float">
            <path
              d="M44 12l4.8 12.2L61 29l-12.2 4.8L44 46l-4.8-12.2L27 29l12.2-4.8L44 12z"
              className="fill-primary"
            />
          </g>
          <path d="M22 44l2 5 5 2-5 2-2 5-2-5-5-2 5-2 2-5z" className="fill-highlight study-twinkle-a" />
          <path d="M68 18l1.6 3.8 3.8 1.6-3.8 1.6-1.6 3.8-1.6-3.8-3.8-1.6 3.8-1.6 1.6-3.8z" className="fill-highlight study-twinkle-b" />
        </svg>
      ) : (
        <svg viewBox="0 0 96 72" fill="none" className="h-18 w-auto overflow-visible">
          <g className="study-gentle-float">
            {/* Open book */}
            <path
              d="M48 24c-8-5-18-7-30-6v34c12-1 22 1 30 6 8-5 18-7 30-6V18c-12-1-22 1-30 6z"
              className="fill-card stroke-primary"
              strokeWidth="2.2"
              strokeLinejoin="round"
            />
            <path d="M48 24v34" className="stroke-primary" strokeWidth="2" strokeLinecap="round" />
            <path d="M25 30h16M25 38h13M55 30h16M55 38h13" className="stroke-primary/40" strokeWidth="2.2" strokeLinecap="round" />
            <path d="M45 55v10l3-2.5 3 2.5V55" className="fill-highlight" />
          </g>
          <path d="M48 4l1.8 4.2 4.2 1.8-4.2 1.8-1.8 4.2-1.8-4.2-4.2-1.8 4.2-1.8z" className="fill-highlight study-twinkle-a" />
        </svg>
      )}
    </div>
  );
}
