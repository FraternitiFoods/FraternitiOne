import { cn } from "cn";
import { compactMoney, type DailyPoint } from "@/lib/site-expense-report-calc";
import { money } from "./format-money";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function dayLabel(date: string, showMonth: boolean): string {
  const day = Number(date.slice(8, 10));
  return showMonth ? `${day} ${MONTHS[Number(date.slice(5, 7)) - 1]}` : String(day);
}

/**
 * Last N days: a bar per day for the ₹ paid, the number of entries under it.
 * Plain HTML/CSS (no chart library), scales to any width; the newest day is the
 * strong bar. Each column has a text tooltip and the whole chart a text summary.
 */
export function DailyChart({ points }: { points: DailyPoint[] }) {
  const max = Math.max(...points.map((p) => p.paid), 0);
  const totalPaid = points.reduce((n, p) => n + p.paid, 0);
  const totalCount = points.reduce((n, p) => n + p.count, 0);

  if (totalCount === 0) {
    return <p className="py-10 text-center text-sm text-muted-foreground">No entries in the last {points.length} days.</p>;
  }

  return (
    <div role="img" aria-label={`${points.length}-day chart: ${money(totalPaid)} paid across ${totalCount} entries`}>
      <div className="flex h-36 items-end gap-1 sm:gap-2">
        {points.map((p, i) => {
          const last = i === points.length - 1;
          const height = max > 0 ? Math.max(p.paid > 0 ? 3 : 0, (p.paid / max) * 100) : 0;
          return (
            <div key={p.date} className="flex h-full flex-1 flex-col items-center justify-end gap-1" title={`${dayLabel(p.date, true)}: ${money(p.paid)} in ${p.count} ${p.count === 1 ? "entry" : "entries"}`}>
              <span className="text-[9px] leading-none text-muted-foreground tabular-nums sm:text-[10px]">{p.paid > 0 ? compactMoney(p.paid) : ""}</span>
              <div className={cn("w-full rounded-t-sm", last ? "bg-foreground" : "bg-foreground/25")} style={{ height: `${height}%` }} />
            </div>
          );
        })}
      </div>
      <div className="mt-1 flex gap-1 border-t border-foreground/10 pt-1 sm:gap-2">
        {points.map((p, i) => (
          <div key={p.date} className="flex-1 text-center">
            <div className={cn("text-[10px] sm:text-xs", i === points.length - 1 ? "font-semibold" : "text-muted-foreground")}>
              {dayLabel(p.date, i === 0 || p.date.endsWith("-01"))}
            </div>
            <div className={cn("text-[11px] tabular-nums sm:text-sm", p.count === 0 && "text-muted-foreground/50")}>{p.count}</div>
          </div>
        ))}
      </div>
      <p className="mt-2 text-xs text-muted-foreground">Bars: ₹ paid that day. Numbers under each day: entries.</p>
    </div>
  );
}
