import Link from "next/link";
import { redirect } from "next/navigation";
import { canViewGroup } from "@/lib/attendance/access";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { findActiveDay } from "@/lib/attendance/day-state";
import { getMyLeaves } from "@/lib/attendance/leave-data";
import { istClock, istDateKey, nextAction } from "@/lib/attendance/rules";
import { getAttendanceSettings } from "@/lib/attendance/settings";
import { attendanceHome, COMPANY_ATTENDANCE_PATH, isCompanyEmployee } from "@/lib/role-access";
import { EmployeeHome } from "../_components/employee-home";
import { MyLeave } from "../_components/my-leave";

/** An employee's own screen: check in / out and their leave. Everything loads together, one trip to the database. */
export default async function MyAttendancePage() {
  const user = await requireUser();
  const viewer = canViewGroup(user, "COMPANY");
  if (!isCompanyEmployee(user)) redirect(viewer ? COMPANY_ATTENDANCE_PATH : user.role === "SITE_SUPERVISOR" ? attendanceHome(user) : "/");
  const now = new Date();
  const todayKey = istDateKey(now);
  const [offices, settings, day, lastDay, leave] = await Promise.all([
    db.attPlace.findMany({ where: { isOffice: true, employees: { some: { userId: user.id } } }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    getAttendanceSettings("COMPANY"),
    findActiveDay(user.id, now, "COMPANY"),
    db.attDay.findFirst({ where: { userId: user.id, group: "COMPANY" }, orderBy: { date: "desc" }, select: { officeId: true } }),
    getMyLeaves(user.id, todayKey),
  ]);
  const today = leave.items.find((l) => l.status === "APPROVED" && l.from <= todayKey && todayKey <= l.to);
  const next = nextAction(day);
  return (
    <div className="mx-auto max-w-md space-y-5 py-2">
      {viewer && <Link href={COMPANY_ATTENDANCE_PATH} className="text-sm font-medium text-primary">← Company Attendance</Link>}
      <div>
        <div className="text-xl font-semibold">Hi, {user.name}</div>
        <div className="text-sm text-muted-foreground">{now.toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", weekday: "long", day: "numeric", month: "long" })}</div>
      </div>
      {offices.length === 0 ? (
        <div className="rounded-2xl border bg-card p-5">
          <div className="text-lg font-medium">No office assigned yet</div>
          <p className="mt-1 text-sm text-muted-foreground">Please ask Admin to add your office.</p>
        </div>
      ) : (
        <EmployeeHome
          offices={offices}
          defaultOfficeId={[day?.officeId, lastDay?.officeId].find((id) => offices.some((o) => o.id === id)) ?? offices[0].id}
          action={next === "PRESENCE" ? "CHECK_OUT" : next}
          checkInTime={day?.checkInAt ? istClock(day.checkInAt) : null}
          checkInAtIso={day?.checkInAt?.toISOString() ?? null}
          checkOutTime={day?.checkOutAt ? istClock(day.checkOutAt) : null}
          leaveToday={today?.what ?? null}
          selfieRequired={settings.selfieRequired}
          tracked={settings.liveTrackingEnabled}
        />
      )}
      <MyLeave items={leave.items} totals={leave.totals} year={todayKey.slice(0, 4)} />
    </div>
  );
}
