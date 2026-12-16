import Link from "next/link";
import { db } from "@/lib/db";
import { requireAttendanceAdmin } from "@/lib/attendance/access";
import { getWorkersReport } from "@/lib/attendance/admin-data";
import { isMonthKey } from "@/lib/attendance/admin-rules";
import { istDateKey } from "@/lib/attendance/rules";
import { TRADES } from "@/lib/attendance/workers";

const tradeName = (v: string) => TRADES.find((t) => t.value === v)?.en ?? v;

export default async function WorkersReportPage({ searchParams }: { searchParams: Promise<{ month?: string; site?: string }> }) {
  await requireAttendanceAdmin();
  const q = await searchParams;
  const month = isMonthKey(q.month) ? q.month : istDateKey(new Date()).slice(0, 7);
  const sites = await db.site.findMany({ where: { isActive: true }, select: { id: true, name: true }, orderBy: { name: "asc" } });
  const siteId = sites.find((s) => s.id === q.site)?.id ?? sites[0]?.id;
  const report = siteId ? await getWorkersReport(month, siteId) : null;

  return (
    <div className="space-y-4">
      <form className="flex flex-wrap items-end gap-2" method="get">
        <label className="text-xs text-muted-foreground">Month<input type="month" name="month" defaultValue={month} className="mt-0.5 block h-9 rounded-lg border bg-background px-2 text-sm" /></label>
        <label className="text-xs text-muted-foreground">Site
          <select name="site" defaultValue={siteId} className="mt-0.5 block h-9 rounded-lg border bg-background px-2 text-sm">
            {sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </label>
        <button type="submit" className="h-9 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground">Show</button>
        {siteId && <a href={`/api/attendance/export/workers?month=${month}&site=${siteId}`} className="flex h-9 items-center rounded-lg border px-4 text-sm font-medium">Export CSV</a>}
        {siteId && <Link href={`/attendance/workers?site=${siteId}`} className="flex h-9 items-center rounded-lg border px-4 text-sm font-medium">Edit worker list</Link>}
      </form>

      {!report ? <p className="text-sm text-muted-foreground">Koi site nahi mili.</p> : (
        <>
          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-xl border bg-card p-4">
              <h2 className="mb-2 text-sm font-medium">Trade-wise days</h2>
              <ul className="space-y-1 text-sm">{report.byTrade.map((t) => <li key={t.trade} className="flex justify-between"><span>{tradeName(t.trade)}</span><span className="font-semibold">{t.days}</span></li>)}</ul>
            </div>
            <div className="rounded-xl border bg-card p-4">
              <h2 className="mb-2 text-sm font-medium">Contractor-wise days</h2>
              <ul className="space-y-1 text-sm">{report.byContractor.map((t) => <li key={t.contractor} className="flex justify-between"><span>{t.contractor}</span><span className="font-semibold">{t.days}</span></li>)}</ul>
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border bg-card">
            <table className="w-full min-w-[560px] text-sm">
              <thead className="bg-muted/50 text-left text-xs text-muted-foreground"><tr><th className="px-3 py-2">Worker</th><th className="px-3 py-2">Trade</th><th className="px-3 py-2">Contractor</th><th className="px-3 py-2">Present</th><th className="px-3 py-2">Half</th><th className="px-3 py-2">Absent</th><th className="px-3 py-2">Days</th></tr></thead>
              <tbody className="divide-y">
                {report.perWorker.map((w) => (
                  <tr key={w.id}><td className="px-3 py-1.5 font-medium">{w.name}</td><td className="px-3 py-1.5">{tradeName(w.trade)}</td><td className="px-3 py-1.5">{w.contractor}</td><td className="px-3 py-1.5">{w.present}</td><td className="px-3 py-1.5">{w.half}</td><td className="px-3 py-1.5">{w.absent}</td><td className="px-3 py-1.5 font-semibold">{w.days}</td></tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="overflow-x-auto rounded-xl border bg-card">
            <table className="w-full min-w-[420px] text-sm">
              <thead className="bg-muted/50 text-left text-xs text-muted-foreground"><tr><th className="px-3 py-2">Date</th><th className="px-3 py-2">Present</th><th className="px-3 py-2">Half</th><th className="px-3 py-2">Absent</th></tr></thead>
              <tbody className="divide-y">
                {report.daily.filter((d) => d.present + d.half + d.absent > 0).map((d) => (
                  <tr key={d.dateKey}><td className="px-3 py-1.5">{d.dateKey}</td><td className="px-3 py-1.5">{d.present}</td><td className="px-3 py-1.5">{d.half}</td><td className="px-3 py-1.5">{d.absent}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
