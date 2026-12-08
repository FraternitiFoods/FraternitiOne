import { money } from "./format-money";
import type { MoneyTotals } from "@/lib/site-expense-data";

/** Paid / Received / Left to reimburse (handoff section 1). */
export function TotalsStrip({ totals, label }: { totals: MoneyTotals; label?: string }) {
  const cells = [
    { label: "Total paid", value: money(totals.paid) },
    { label: "Total received", value: money(totals.received) },
    { label: "Left to reimburse", value: money(totals.left), strong: true },
    { label: label ?? "Entries", value: String(totals.count) },
  ];
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {cells.map((c) => (
        <div key={c.label} className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
          <div className="text-xs text-muted-foreground">{c.label}</div>
          <div className={c.strong ? "text-xl font-semibold" : "text-xl"}>{c.value}</div>
        </div>
      ))}
    </div>
  );
}
