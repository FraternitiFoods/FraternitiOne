import Link from "next/link";
import { requireAttendanceAdmin } from "@/lib/attendance/access";
import { getAttendanceSettings } from "@/lib/attendance/settings";
import { SupervisorHome } from "../_components/supervisor-home";

/** Admin trying the supervisor screen on their own phone. Only when "Admin bhi test ke liye attendance laga sake" is on in Settings. */
export default async function AttendanceMePage() {
  const user = await requireAttendanceAdmin();
  const settings = await getAttendanceSettings();
  if (!settings.adminCanMark) {
    return (
      <p className="rounded-xl border bg-card p-4 text-sm">
        Admin ki apni attendance band hai. Test ke liye <Link href="/attendance/settings" className="underline">Settings</Link> mein &quot;Admin bhi test ke liye attendance laga sake&quot; ON karo.
      </p>
    );
  }
  return <div className="mx-auto max-w-md"><SupervisorHome userId={user.id} name={user.name} allSites /></div>;
}
