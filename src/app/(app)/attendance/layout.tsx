import type { ReactNode } from "react";
import { requireAttendanceUser, canAdminAttendance } from "@/lib/attendance/access";
import { db } from "@/lib/db";
import { getAttendanceSettings } from "@/lib/attendance/settings";
import { PageHeader } from "@/components/page-header";
import { AdminNav } from "./_components/admin-nav";

export default async function AttendanceLayout({ children }: { children: ReactNode }) {
  const user = await requireAttendanceUser();
  // A supervisor gets the bare one-screen page: no header, no tabs, nothing else to tap.
  if (!canAdminAttendance(user)) return <div className="mx-auto max-w-md">{children}</div>;
  const [pendingReview, settings] = await Promise.all([db.attDay.count({ where: { reviewStatus: "PENDING" } }), getAttendanceSettings()]);
  return (
    <div>
      <PageHeader title="Attendance" subtitle="Supervisor aur site ki attendance, sites ka GPS aur settings." isFranchisee={false} />
      <AdminNav pendingReview={pendingReview} showSelf={settings.adminCanMark} />
      {children}
    </div>
  );
}
