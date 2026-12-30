import { requireAttendanceUser, canAdminAttendance } from "@/lib/attendance/access";
import { AdminToday } from "../_components/admin-today";
import { SupervisorHome } from "../_components/supervisor-home";

export default async function AttendancePage({ searchParams }: { searchParams: Promise<{ date?: string; site?: string; flag?: string; test?: string }> }) {
  const user = await requireAttendanceUser();
  if (!canAdminAttendance(user)) return <SupervisorHome userId={user.id} name={user.name} />;
  return <AdminToday params={await searchParams} />;
}
