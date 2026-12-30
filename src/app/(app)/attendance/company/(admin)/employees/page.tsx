import Link from "next/link";
import { db } from "@/lib/db";
import { requireAttendanceAdmin } from "@/lib/attendance/access";
import { hasRealEmail } from "@/lib/attendance/mobile";
import { ROLE_LABELS } from "@/lib/format";
import { COMPANY_ATTENDANCE_PATH } from "@/lib/role-access";
import { EmployeeRow } from "../../_components/employee-row";

/** Every user except site supervisors. Admin switches people ON one by one and picks their office. Accounts are made in Manage users. */
export default async function CompanyEmployeesPage() {
  await requireAttendanceAdmin();
  const [offices, users] = await Promise.all([
    db.attPlace.findMany({ where: { isOffice: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    db.user.findMany({
      where: { role: { not: "SITE_SUPERVISOR" }, OR: [{ isActive: true }, { companyAttendance: true }] },
      select: { id: true, name: true, email: true, username: true, role: true, isActive: true, companyAttendance: true, isTestSupervisor: true, deviceBoundAt: true, attOffices: { select: { officeId: true } } },
      orderBy: { name: "asc" },
    }),
  ]);
  const row = (u: (typeof users)[number]) => (
    <EmployeeRow
      key={`${u.id}-${u.companyAttendance}`}
      id={u.id}
      name={u.name}
      login={[u.username, hasRealEmail(u.email) ? u.email : null].filter(Boolean).join(" · ")}
      role={ROLE_LABELS[u.role]}
      isActive={u.isActive}
      on={u.companyAttendance}
      isTest={u.isTestSupervisor}
      phoneBound={!!u.deviceBoundAt}
      officeIds={u.attOffices.map((o) => o.officeId)}
      offices={offices}
    />
  );
  const on = users.filter((u) => u.companyAttendance);
  const off = users.filter((u) => !u.companyAttendance);
  return (
    <div className="space-y-5">
      <p className="text-sm text-muted-foreground">
        Switch a person ON and pick their office. They then log in to the Fraterniti Tracker app with their usual email or username. New accounts are made in <Link href="/users" className="underline">Manage users</Link>.
      </p>
      {offices.length === 0 && (
        <Link href={`${COMPANY_ATTENDANCE_PATH}/offices`} className="block rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">Add an office first. Without one nobody can be switched ON.</Link>
      )}
      <section className="rounded-xl border bg-card">
        <h2 className="border-b px-4 py-3 font-medium">Attendance ON ({on.length})</h2>
        {on.length === 0 ? <p className="p-4 text-sm text-muted-foreground">Nobody yet.</p> : <ul className="divide-y">{on.map(row)}</ul>}
      </section>
      {off.length > 0 && (
        <section className="rounded-xl border bg-card">
          <h2 className="border-b px-4 py-3 font-medium">Attendance OFF ({off.length})</h2>
          <ul className="divide-y">{off.map(row)}</ul>
        </section>
      )}
    </div>
  );
}
