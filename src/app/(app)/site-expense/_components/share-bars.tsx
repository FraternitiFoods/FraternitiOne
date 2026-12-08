import { money } from "./format-money";

export type ShareBarRow = { key: string; label: string; paid: number; count: number; pct: number };

/** "Paid by …": a label, the ₹ and share, and a bar showing the share. Biggest first (the caller sorts). */
export function ShareBars({ rows, emptyText = "Nothing yet." }: { rows: ShareBarRow[]; emptyText?: string }) {
  if (rows.length === 0) return <p className="py-3 text-sm text-muted-foreground">{emptyText}</p>;
  return (
    <ul className="space-y-3">
      {rows.map((r) => (
        <li key={r.key}>
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="min-w-0 truncate font-medium">{r.label}</span>
            <span className="shrink-0 tabular-nums">
              {money(r.paid)} <span className="text-muted-foreground">· {r.pct}%</span>
            </span>
          </div>
          <div className="mt-1 h-2 overflow-hidden rounded-full bg-foreground/10" role="presentation">
            <div className="h-full rounded-full bg-foreground/70" style={{ width: `${Math.max(r.pct, r.paid > 0 ? 1 : 0)}%` }} />
          </div>
          <div className="mt-0.5 text-[11px] text-muted-foreground">
            {r.count} {r.count === 1 ? "entry" : "entries"}
          </div>
        </li>
      ))}
    </ul>
  );
}
