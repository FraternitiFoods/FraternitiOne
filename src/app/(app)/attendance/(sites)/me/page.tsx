import Link from "next/link";
import { requireAttendanceAdmin } from "@/lib/attendance/access";
import { getAttendanceSettings } from "@/lib/attendance/settings";
import { SupervisorHome } from "../../_components/supervisor-home";

/** Admin trying the supervisor screen on their own phone. Only when "Admin can also mark attendance (for testing)" is on in Settings. */
export default async function AttendanceMePage() {
  const user = await requireAttendanceAdmin();
  const settings = await getAttendanceSettings();
  if (!settings.adminCanMark) {
    return (
      <p className="rounded-xl border bg-card p-4 text-sm">
        Admin attendance is switched off. To test it, turn ON &quot;Admin can also mark attendance (for testing)&quot; in <Link href="/attendance/settings" className="underline">Settings</Link>.
      </p>
    );
  }
  return <div className="mx-auto max-w-md"><SupervisorHome userId={user.id} name={user.name} allSites /></div>;
}
