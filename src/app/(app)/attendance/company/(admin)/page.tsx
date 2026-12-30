import Form from "next/form";
import Link from "next/link";
import { db } from "@/lib/db";
import { requireCompanyViewer } from "@/lib/attendance/access";
import { getDaysFor, type NotYet } from "@/lib/attendance/admin-data";
import { wording } from "@/lib/attendance/groups";
import { EVENT_FLAGS, istDateKey, isValidDateKey } from "@/lib/attendance/rules";
import { COMPANY_ATTENDANCE_PATH } from "@/lib/role-access";
import { DayTable } from "../../_components/day-table";
import { ShowTest } from "../../_components/show-test";

function People({ title, people }: { title: string; people: (NotYet & { leave?: string })[] }) {
  if (people.length === 0) return null;
  return (
    <div className="rounded-xl border bg-card p-4">
      <h2 className="mb-2 text-sm font-medium">{title} ({people.length})</h2>
      <ul className="flex flex-wrap gap-2 text-sm">
        {people.map((p) => <li key={p.id} className="rounded-full bg-muted px-3 py-1">{p.name} <span className="text-xs text-muted-foreground">· {p.leave ?? p.sites.join(", ")}</span></li>)}
      </ul>
    </div>
  );
}

/** One day of the office at a glance. */
export default async function CompanyTodayPage({ searchParams }: { searchParams: Promise<{ date?: string; office?: string; flag?: string; test?: string }> }) {
  const { canEdit } = await requireCompanyViewer();
  const q = await searchParams;
  const todayKey = istDateKey(new Date());
  const dateKey = isValidDateKey(q.date) ? q.date : todayKey;
  const officeId = q.office || undefined;
  const includeTest = q.test === "1";
  const [{ rows: all, notYet, onLeave }, offices] = await Promise.all([
    getDaysFor(dateKey, officeId, { includeTest, group: "COMPANY" }),
    db.attPlace.findMany({ where: { isOffice: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  const rows = q.flag ? all.filter((r) => r.flags.includes(q.flag!)) : all;
  const counts = [
    { label: "Checked in", value: all.length },
    { label: "Not yet", value: notYet.length },
    { label: "On leave / WFH", value: onLeave.length },
    { label: "Late", value: all.filter((r) => r.late).length },
    { label: "Flagged", value: all.filter((r) => r.flags.length > 0).length },
  ];
  const box = "mt-0.5 block h-9 rounded-lg border bg-background px-2 text-sm";

  return (
    <div className="space-y-4">
      {canEdit && offices.length === 0 && (
        <Link href={`${COMPANY_ATTENDANCE_PATH}/offices`} className="block rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          Start here: add your office with its GPS point, then switch people ON in Employees.
        </Link>
      )}
      <dl className="grid grid-cols-3 gap-y-3 rounded-2xl bg-teal-50 px-2 py-4 text-center text-teal-950 sm:grid-cols-5">
        {counts.map((c) => (
          <div key={c.label} className="flex flex-col-reverse">
            <dt className="text-xs text-teal-800">{c.label}</dt>
            <dd className="text-2xl font-semibold tabular-nums">{c.value}</dd>
          </div>
        ))}
      </dl>
      {/* key: the boxes show the new address after a "Show" without a page reload */}
      <Form key={JSON.stringify(q)} action={COMPANY_ATTENDANCE_PATH} className="flex flex-wrap items-end gap-2">
        {includeTest && <input type="hidden" name="test" value="1" />}
        <label className="text-xs text-muted-foreground">Date<input type="date" name="date" defaultValue={dateKey} max={todayKey} className={box} /></label>
        <label className="text-xs text-muted-foreground">Office
          <select name="office" defaultValue={officeId ?? ""} className={box}>
            <option value="">All offices</option>
            {offices.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
          </select>
        </label>
        <label className="text-xs text-muted-foreground">Flag
          <select name="flag" defaultValue={q.flag ?? ""} className={box}>
            <option value="">Any</option>
            {Object.values(EVENT_FLAGS).map((f) => <option key={f} value={f}>{wording("COMPANY", f)}</option>)}
          </select>
        </label>
        <button type="submit" className="h-9 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground">Show</button>
        <ShowTest path={COMPANY_ATTENDANCE_PATH} params={q} on={includeTest} />
      </Form>
      <DayTable rows={rows} group="COMPANY" />
      <People title="Not checked in" people={notYet} />
      <People title="On leave / working from home" people={onLeave} />
    </div>
  );
}
