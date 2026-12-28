import Link from "next/link";
import { db } from "@/lib/db";
import { getDaysFor } from "@/lib/attendance/admin-data";
import { EVENT_FLAGS, istDateKey } from "@/lib/attendance/rules";
import { DayTable } from "./day-table";
import { ShowTest } from "./show-test";

type Params = { date?: string; site?: string; flag?: string; test?: string };

/** Admin home: one day at a glance (cards, filters, table). Everything is computed on read. */
export async function AdminToday({ params }: { params: Params }) {
  const todayKey = istDateKey(new Date());
  const dateKey = params.date && /^\d{4}-\d{2}-\d{2}$/.test(params.date) ? params.date : todayKey;
  const siteId = params.site || undefined;
  const flag = params.flag || undefined;
  const includeTest = params.test === "1";

  const [{ rows: all, notYet }, sites, totalSites, withGeo] = await Promise.all([
    getDaysFor(dateKey, siteId, { includeTest }),
    db.site.findMany({ where: { isActive: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    db.site.count({ where: { isActive: true } }),
    db.attSiteGeo.count({ where: { site: { isActive: true } } }),
  ]);
  const rows = flag ? all.filter((r) => r.flags.includes(flag)) : all;
  const cards = [
    { label: "Checked in", value: all.length },
    { label: "Not yet", value: notYet.length, warn: notYet.length > 0 && dateKey === todayKey },
    { label: "Late", value: all.filter((r) => r.late).length },
    { label: "Flagged", value: all.filter((r) => r.flags.length > 0).length, warn: all.some((r) => r.flags.length > 0) },
    { label: "Missed presence", value: all.filter((r) => r.flags.includes(EVENT_FLAGS.MISSED_PRESENCE)).length },
  ];

  return (
    <div className="space-y-4">
      {totalSites - withGeo > 0 && (
        <Link href="/attendance/sites" className="block rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">
          {totalSites - withGeo} site(s) have no GPS point. Attendance there gets the &quot;Site location not set&quot; flag. Open the Sites page.
        </Link>
      )}

      <form className="flex flex-wrap items-end gap-2" method="get">
        {includeTest && <input type="hidden" name="test" value="1" />}
        <label className="text-xs text-muted-foreground">Date<input type="date" name="date" defaultValue={dateKey} max={todayKey} className="mt-0.5 block h-9 rounded-lg border bg-background px-2 text-sm" /></label>
        <label className="text-xs text-muted-foreground">Site
          <select name="site" defaultValue={siteId ?? ""} className="mt-0.5 block h-9 rounded-lg border bg-background px-2 text-sm">
            <option value="">All sites</option>
            {sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </label>
        <label className="text-xs text-muted-foreground">Flag
          <select name="flag" defaultValue={flag ?? ""} className="mt-0.5 block h-9 rounded-lg border bg-background px-2 text-sm">
            <option value="">Any</option>
            {Object.values(EVENT_FLAGS).map((f) => <option key={f} value={f}>{f}</option>)}
          </select>
        </label>
        <button type="submit" className="h-9 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground">Show</button>
        <ShowTest path="/attendance" params={params} on={includeTest} />
      </form>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {cards.map((c) => (
          <div key={c.label} className={`rounded-xl border p-3 ${c.warn ? "border-amber-400 bg-amber-50" : "bg-card"}`}>
            <div className="text-2xl font-semibold">{c.value}</div>
            <div className="text-xs text-muted-foreground">{c.label}</div>
          </div>
        ))}
      </div>

      <DayTable rows={rows} />

      {notYet.length > 0 && (
        <div className="rounded-xl border bg-card p-4">
          <h2 className="mb-2 text-sm font-medium">Not checked in ({notYet.length})</h2>
          <ul className="flex flex-wrap gap-2 text-sm">
            {notYet.map((s) => <li key={s.id} className="rounded-full bg-muted px-3 py-1">{s.name} <span className="text-xs text-muted-foreground">· {s.sites.join(", ")}</span></li>)}
          </ul>
        </div>
      )}
    </div>
  );
}
