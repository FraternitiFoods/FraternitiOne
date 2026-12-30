import { requireCompanyViewer } from "@/lib/attendance/access";
import { getLeaveBoard } from "@/lib/attendance/leave-data";
import { LEAVE_LABEL, LEAVE_TYPES } from "@/lib/attendance/leave";
import { istDateKey } from "@/lib/attendance/rules";
import { COMPANY_ATTENDANCE_PATH } from "@/lib/role-access";
import { ShowTest } from "../../../_components/show-test";
import { AddLeave } from "../../_components/add-leave";
import { DecideLeave, RemoveLeave } from "../../_components/leave-actions";
import { LeaveLine } from "../../_components/leave-line";

export default async function CompanyLeavePage({ searchParams }: { searchParams: Promise<{ test?: string }> }) {
  const { canEdit } = await requireCompanyViewer();
  const includeTest = (await searchParams).test === "1";
  const todayKey = istDateKey(new Date());
  const { pending, decided, used, people } = await getLeaveBoard(todayKey, includeTest);
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start gap-2">
        {canEdit && people.length > 0 && <AddLeave people={people} />}
        <ShowTest path={`${COMPANY_ATTENDANCE_PATH}/leave`} params={{}} on={includeTest} />
      </div>
      <section className="rounded-xl border bg-card">
        <h2 className="border-b px-4 py-3 font-medium">Waiting for a decision ({pending.length})</h2>
        {pending.length === 0 ? <p className="p-4 text-sm text-muted-foreground">Nothing is waiting.</p> : (
          <ul className="divide-y">{pending.map((l) => <LeaveLine key={l.id} leave={l} showName>{canEdit && <DecideLeave id={l.id} />}</LeaveLine>)}</ul>
        )}
      </section>
      <section className="overflow-x-auto rounded-xl border bg-card">
        <h2 className="border-b px-4 py-3 font-medium">Approved days in {todayKey.slice(0, 4)}</h2>
        {used.length === 0 ? <p className="p-4 text-sm text-muted-foreground">No employees yet.</p> : (
          <table className="w-full min-w-[480px] text-sm">
            <thead className="bg-muted/50 text-left text-xs text-muted-foreground"><tr><th className="px-4 py-2">Employee</th>{LEAVE_TYPES.map((t) => <th key={t} className="px-3 py-2">{LEAVE_LABEL[t]}</th>)}</tr></thead>
            <tbody className="divide-y">
              {used.map((u) => <tr key={u.userId}><td className="px-4 py-2 font-medium">{u.name}</td>{LEAVE_TYPES.map((t) => <td key={t} className="px-3 py-2 tabular-nums">{u.totals[t]}</td>)}</tr>)}
            </tbody>
          </table>
        )}
      </section>
      {decided.length > 0 && (
        <section className="rounded-xl border bg-card">
          <h2 className="border-b px-4 py-3 font-medium">Decided this year</h2>
          <ul className="divide-y">{decided.map((l) => <LeaveLine key={l.id} leave={l} showName>{canEdit && l.status === "APPROVED" && <RemoveLeave id={l.id} />}</LeaveLine>)}</ul>
        </section>
      )}
    </div>
  );
}
