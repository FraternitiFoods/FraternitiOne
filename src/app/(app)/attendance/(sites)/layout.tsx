import type { ReactNode } from "react";
import { requireAttendanceUser, canAdminAttendance } from "@/lib/attendance/access";
import { countPendingReview } from "@/lib/attendance/admin-data";
import { getAttendanceSettings } from "@/lib/attendance/settings";
import { PageHeader } from "@/components/page-header";
import { AdminNav } from "../_components/admin-nav";
import { GroupSwitch } from "../_components/group-switch";

export default async function AttendanceLayout({ children }: { children: ReactNode }) {
  const user = await requireAttendanceUser();
  // A supervisor gets the bare one-screen page: no header, no tabs, nothing else to tap.
  if (!canAdminAttendance(user)) return <div className="mx-auto max-w-md">{children}</div>;
  const [pendingReview, settings] = await Promise.all([countPendingReview(), getAttendanceSettings()]);
  return (
    <div>
      <PageHeader title="Attendance" subtitle="Supervisor attendance, site GPS points and settings." isFranchisee={false} action={<GroupSwitch group="SITE" />} />
      <AdminNav pendingReview={pendingReview} showSelf={settings.adminCanMark} />
      {children}
    </div>
  );
}
