import { db } from "@/lib/db";
import { requireAttendanceAdmin } from "@/lib/attendance/access";
import { getMonthGrid } from "@/lib/attendance/admin-data";
import { MONTH_LEGEND, isMonthKey } from "@/lib/attendance/admin-rules";
import { istDateKey } from "@/lib/attendance/rules";
import { MonthTips } from "../_components/month-tips";
import { ShowTest } from "../_components/show-test";

const CELL: Record<string, string> = { P: "bg-emerald-100 text-emerald-900", L: "bg-amber-100 text-amber-900", H: "bg-sky-100 text-sky-900", S: "bg-sky-50 text-sky-800", A: "bg-red-100 text-red-900", N: "bg-orange-100 text-orange-900", R: "bg-red-200 text-red-950", "…": "text-muted-foreground", "–": "text-muted-foreground" };

export default async function AttendanceMonthPage({ searchParams }: { searchParams: Promise<{ month?: string; site?: string; test?: string }> }) {
  await requireAttendanceAdmin();
  const q = await searchParams;
  const todayKey = istDateKey(new Date());
  const month = isMonthKey(q.month) ? q.month : todayKey.slice(0, 7);
  const siteId = q.site || undefined;
  const includeTest = q.test === "1";
  const [grid, sites] = await Promise.all([
    getMonthGrid(month, todayKey, siteId, { includeTest }),
    db.site.findMany({ where: { isActive: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  const exportHref = `/api/attendance/export/month?month=${month}${siteId ? `&site=${siteId}` : ""}`;
  return (
    <div className="space-y-4">
      <form className="flex flex-wrap items-end gap-2" method="get">
        {includeTest && <input type="hidden" name="test" value="1" />}
        <label className="text-xs text-muted-foreground">Month<input type="month" name="month" defaultValue={month} className="mt-0.5 block h-9 rounded-lg border bg-background px-2 text-sm" /></label>
        <label className="text-xs text-muted-foreground">Site
          <select name="site" defaultValue={siteId ?? ""} className="mt-0.5 block h-9 rounded-lg border bg-background px-2 text-sm">
            <option value="">All sites</option>
            {sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </label>
        <button type="submit" className="h-9 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground">Show</button>
        <a href={exportHref} className="flex h-9 items-center rounded-lg border px-4 text-sm font-medium">Export CSV</a>
        <ShowTest path="/attendance/month" params={q} on={includeTest} />
      </form>

      {grid.rows.length === 0 ? (
        <p className="rounded-xl border bg-card p-4 text-sm text-muted-foreground">No supervisors this month.</p>
      ) : (
        <MonthTips>
        <div className="overflow-x-auto rounded-xl border bg-card">
          <table className="text-xs">
            <thead className="bg-muted/50">
              <tr>
                <th className="sticky left-0 z-10 bg-muted px-3 py-2 text-left">Supervisor</th>
                {grid.dateKeys.map((k) => <th key={k} className="px-1.5 py-2 text-center font-medium">{Number(k.slice(8))}</th>)}
                <th className="px-2 py-2">Days</th><th className="px-2 py-2">Late</th><th className="px-2 py-2">Absent</th><th className="px-2 py-2">Review</th>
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
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        </MonthTips>
      )}
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        {Object.entries(MONTH_LEGEND).map(([k, v]) => <li key={k}><span className="font-semibold text-foreground">{k}</span> {v}</li>)}
      </ul>
    </div>
  );
}
