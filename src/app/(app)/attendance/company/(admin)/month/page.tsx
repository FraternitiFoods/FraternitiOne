import Form from "next/form";
import { db } from "@/lib/db";
import { requireCompanyViewer } from "@/lib/attendance/access";
import { getMonthGrid } from "@/lib/attendance/admin-data";
import { MONTH_LEGEND, isMonthKey } from "@/lib/attendance/admin-rules";
import { LEAVE_LEGEND } from "@/lib/attendance/leave";
import { istDateKey } from "@/lib/attendance/rules";
import { COMPANY_ATTENDANCE_PATH } from "@/lib/role-access";
import { MonthTable } from "../../../_components/month-table";
import { ShowTest } from "../../../_components/show-test";

const PATH = `${COMPANY_ATTENDANCE_PATH}/month`;

export default async function CompanyMonthPage({ searchParams }: { searchParams: Promise<{ month?: string; office?: string; test?: string }> }) {
  await requireCompanyViewer();
  const q = await searchParams;
  const todayKey = istDateKey(new Date());
  const month = isMonthKey(q.month) ? q.month : todayKey.slice(0, 7);
  const officeId = q.office || undefined;
  const includeTest = q.test === "1";
  const [grid, offices] = await Promise.all([
    getMonthGrid(month, todayKey, officeId, { includeTest, group: "COMPANY" }),
    db.attPlace.findMany({ where: { isOffice: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  const box = "mt-0.5 block h-9 rounded-lg border bg-background px-2 text-sm";
  return (
    <div className="space-y-4">
      <Form key={JSON.stringify(q)} action={PATH} className="flex flex-wrap items-end gap-2">
        {includeTest && <input type="hidden" name="test" value="1" />}
        <label className="text-xs text-muted-foreground">Month<input type="month" name="month" defaultValue={month} className={box} /></label>
        <label className="text-xs text-muted-foreground">Office
          <select name="office" defaultValue={officeId ?? ""} className={box}>
            <option value="">All offices</option>
            {offices.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
          </select>
        </label>
        <button type="submit" className="h-9 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground">Show</button>
        <a href={`/api/attendance/export/month?group=COMPANY&month=${month}${officeId ? `&site=${officeId}` : ""}`} className="flex h-9 items-center rounded-lg border px-4 text-sm font-medium">Export CSV</a>
        <ShowTest path={PATH} params={q} on={includeTest} />
      </Form>
      {grid.rows.length === 0 ? <p className="rounded-xl border bg-card p-4 text-sm text-muted-foreground">No employees this month.</p> : <MonthTable grid={grid} group="COMPANY" />}
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        {Object.entries({ ...MONTH_LEGEND, ...LEAVE_LEGEND }).map(([k, v]) => <li key={k}><span className="font-semibold text-foreground">{k}</span> {v}</li>)}
      </ul>
    </div>
  );
}
