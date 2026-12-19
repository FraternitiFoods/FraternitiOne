import { requireAttendanceAdmin } from "@/lib/attendance/access";
import { getAttendanceSettings } from "@/lib/attendance/settings";
import { getLiveRows } from "@/lib/attendance/live-data";
import { LiveMap } from "../_components/live-map";

export default async function AttendanceLivePage() {
  await requireAttendanceAdmin();
  const settings = await getAttendanceSettings();
  const rows = await getLiveRows();
  return <LiveMap initialRows={rows} enabled={settings.liveTrackingEnabled} />;
}
