import type { MonthGrid } from "@/lib/attendance/admin-data";
import { wording, type AttGroup } from "@/lib/attendance/groups";
import { MonthTips } from "./month-tips";

const LEAVE = "bg-violet-100 text-violet-900";
const CELL: Record<string, string> = {
  P: "bg-emerald-100 text-emerald-900", L: "bg-amber-100 text-amber-900", H: "bg-sky-100 text-sky-900", S: "bg-sky-50 text-sky-800",
  A: "bg-red-100 text-red-900", N: "bg-orange-100 text-orange-900", R: "bg-red-200 text-red-950", "…": "text-muted-foreground", "–": "text-muted-foreground",
  CL: LEAVE, SL: LEAVE, UL: LEAVE, "½CL": LEAVE, "½SL": LEAVE, "½UL": LEAVE, WFH: "bg-teal-100 text-teal-900", "½WFH": "bg-teal-100 text-teal-900",
};

/** One row per person, one column per day. The company side also shows leave used this month. */
export function MonthTable({ grid, group = "SITE" }: { grid: MonthGrid; group?: AttGroup }) {
  const company = group === "COMPANY";
  return (
    <MonthTips>
      <div className="overflow-x-auto rounded-xl border bg-card">
        <table className="text-xs">
          <thead className="bg-muted/50">
            <tr>
              <th className="sticky left-0 z-10 bg-muted px-3 py-2 text-left">{wording(group, "Supervisor")}</th>
              {grid.dateKeys.map((k) => <th key={k} className="px-1.5 py-2 text-center font-medium">{Number(k.slice(8))}</th>)}
              <th className="px-2 py-2">Days</th><th className="px-2 py-2">Late</th><th className="px-2 py-2">Absent</th><th className="px-2 py-2">Review</th>
              {company && <><th className="px-2 py-2">Casual</th><th className="px-2 py-2">Sick</th><th className="px-2 py-2">Unpaid</th><th className="px-2 py-2">WFH</th></>}
            </tr>
          </thead>
          <tbody className="divide-y">
            {grid.rows.map((r) => (
              <tr key={r.userId}>
                <td className="sticky left-0 z-10 bg-card px-3 py-1.5 whitespace-nowrap"><div className="font-medium">{r.name}</div><div className="text-[10px] text-muted-foreground">{r.sites}</div></td>
                {r.codes.map((c, i) => <td key={i} data-tip={r.tips[i] || undefined} className={`px-1.5 py-1.5 text-center font-semibold ${CELL[c] ?? ""}`}>{c}</td>)}
                <td className="px-2 text-center font-semibold">{r.totals.presentDays}</td>
                <td className="px-2 text-center">{r.totals.late}</td>
                <td className="px-2 text-center">{r.totals.absent}</td>
                <td className="px-2 text-center">{r.totals.toReview}</td>
                {company && (["CASUAL", "SICK", "UNPAID", "WFH"] as const).map((t) => <td key={t} className="px-2 text-center">{r.leave?.[t] ?? 0}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </MonthTips>
  );
}
