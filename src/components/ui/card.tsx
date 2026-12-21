import type { ReactNode } from "react";
import { cn } from "./cn";

/** White "window" card floating on the sky. */
export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <section
      className={cn(
        "min-w-0 overflow-hidden rounded-2xl border border-white/80 bg-white/92 shadow-[0_10px_40px_-12px_rgb(60,80,120,0.25)] backdrop-blur-sm",
        className,
      )}
    >
      {children}
    </section>
  );
}

/** Title bar styled like a little desktop window (three dots + label). */
export function CardHeader({ title, description, action }: { title: string; description?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-gradient-to-b from-[#f7f1f4] to-[#f2eaee] px-4 py-2.5">
      <div className="flex min-w-0 items-center gap-3">
        <span className="flex shrink-0 gap-1.5" aria-hidden>
          <span className="h-2.5 w-2.5 rounded-full bg-[#f28b8b]" />
          <span className="h-2.5 w-2.5 rounded-full bg-[#f5cf6a]" />
          <span className="h-2.5 w-2.5 rounded-full bg-[#8fd08f]" />
        </span>
        <div className="min-w-0">
          <h2 className="truncate text-sm font-semibold text-ink">{title}</h2>
          {description && <p className="truncate text-xs text-muted">{description}</p>}
        </div>
      </div>
      {action}
    </div>
  );
}

/**
 * Big black headline with an italic serif word on a yellow highlighter stroke,
 * e.g. title="Your" accent="invoices".
 */
export function PageHeader({
  title,
  accent,
  description,
  actions,
}: {
  title: string;
  accent?: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-4xl font-semibold leading-[1.05] tracking-[-0.03em] text-ink sm:text-5xl">
          {title}
          {accent && (
            <>
              {" "}
              <em className="highlight font-serif text-[1.12em] font-normal tracking-normal">{accent}</em>
            </>
          )}
        </h1>
        {description && <p className="mt-3 max-w-xl text-sm text-ink-soft">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

/** Polaroid-style frame: a tinted "photo" area with a handwritten-ish caption. */
export function Polaroid({
  caption,
  tint = "sky",
  tilt = 0,
  className,
  children,
}: {
  caption: ReactNode;
  tint?: "sky" | "pink" | "butter" | "mint" | "white";
  tilt?: -2 | -1 | 0 | 1 | 2;
  className?: string;
  children: ReactNode;
}) {
  const tints = {
    sky: "bg-gradient-to-br from-sky-100 to-sky-200",
    pink: "bg-gradient-to-br from-blush-50 to-blush-100",
    butter: "bg-gradient-to-br from-[#fffbe3] to-butter-soft",
    mint: "bg-gradient-to-br from-[#effaf3] to-[#d9f1e2]",
    white: "bg-white",
  };
  const tilts = { [-2]: "-rotate-2", [-1]: "-rotate-1", 0: "", 1: "rotate-1", 2: "rotate-2" } as const;
  return (
    <div
      className={cn(
        "rounded-md bg-white p-2.5 pb-3 shadow-[0_12px_30px_-10px_rgb(60,80,120,0.35)] transition-transform duration-300 hover:rotate-0 hover:-translate-y-0.5",
        tilts[tilt],
        className,
      )}
    >
      <div className={cn("rounded-sm px-4 py-4", tints[tint])}>{children}</div>
      <p className="mt-2 px-1 font-serif text-[15px] italic text-ink-soft">{caption}</p>
    </div>
  );
}

export function EmptyState({ title, description, action }: { title: string; description?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-6 py-14 text-center">
      <p className="font-serif text-2xl italic text-ink">{title}</p>
      {description && <p className="max-w-sm text-sm text-muted">{description}</p>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-xl bg-white/60", className)} />;
}

export function PageSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading">
      <div className="mt-2 rounded-2xl border border-white/80 bg-white/70 p-5">
        {Array.from({ length: rows }).map((_, i) => (
          <Skeleton key={i} className="mb-3 h-6 w-full bg-line/70 last:mb-0" />
        ))}
      </div>
    </div>
  );
}
