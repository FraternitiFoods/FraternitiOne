import type { ReactNode } from "react";
import { cn } from "cn";
import { formatInr } from "@/lib/site-expense/money";

/** ₹ in Indian grouping; whole rupees show without ".00". */
export function inr(v: number | null | undefined): string {
  const n = v ?? 0;
  return formatInr(n, Number.isInteger(Math.round(n * 100) / 100) && Math.round(n * 100) % 100 === 0 ? 0 : 2);
}

export function Card({ title, note, action, children, className }: { title?: ReactNode; note?: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn("min-w-0 rounded-xl bg-card p-4 ring-1 ring-foreground/10", className)}>
      {(title || action) && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            {title && <h2 className="text-base font-semibold">{title}</h2>}
            {note && <p className="text-xs text-muted-foreground">{note}</p>}
          </div>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function Kpi({ label, value, hint, tone }: { label: string; value: ReactNode; hint?: ReactNode; tone?: "warn" | "bad" | "good" }) {
  return (
    <div className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
      <div className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">{label}</div>
      <div className={cn("mt-1 text-2xl font-semibold tabular-nums", tone === "bad" && "text-destructive", tone === "warn" && "text-amber-600 dark:text-amber-400", tone === "good" && "text-emerald-600 dark:text-emerald-400")}>{value}</div>
      {hint && <div className="mt-1 text-xs text-muted-foreground">{hint}</div>}
    </div>
  );
}

export function KpiGrid({ children, cols = 4 }: { children: ReactNode; cols?: 3 | 4 }) {
  return <div className={cn("grid gap-3", cols === 4 ? "grid-cols-2 lg:grid-cols-4" : "grid-cols-1 sm:grid-cols-3")}>{children}</div>;
}

const PILL = {
  good: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300",
  warn: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300",
  bad: "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300",
  mute: "bg-muted text-muted-foreground",
} as const;

export function Pill({ tone = "mute", children }: { tone?: keyof typeof PILL; children: ReactNode }) {
  return <span className={cn("inline-block rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap", PILL[tone])}>{children}</span>;
}

/** Shared look for native form controls (same as the app's Input). */
export const controlClass =
  "h-8 min-w-0 rounded-lg border border-input bg-transparent px-2.5 py-1 text-sm outline-none transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-input/30";

export const th = "px-2 py-2 text-left text-xs font-medium text-muted-foreground whitespace-nowrap";
export const td = "px-2 py-2 align-top border-t border-border";
export const tdNum = `${td} text-right tabular-nums whitespace-nowrap`;

export function Empty({ children }: { children: ReactNode }) {
  return <p className="rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted-foreground">{children}</p>;
}

export function Field({ label, children, hint, className }: { label: string; children: ReactNode; hint?: string; className?: string }) {
  return (
    <label className={cn("flex min-w-0 flex-col gap-1 text-xs text-muted-foreground", className)}>
      {label}
      {children}
      {hint && <span className="text-[11px]">{hint}</span>}
    </label>
  );
}
