import { requireAttendanceAdmin } from "@/lib/attendance/access";
import { getAttendanceSettings } from "@/lib/attendance/settings";
import { getLiveRows } from "@/lib/attendance/live-data";
import { ShowTest } from "../../_components/show-test";
import { LiveMap } from "../../_components/live-map";

export default async function AttendanceLivePage({ searchParams }: { searchParams: Promise<{ test?: string }> }) {
  await requireAttendanceAdmin();
  const includeTest = (await searchParams).test === "1";
  const [settings, rows] = await Promise.all([getAttendanceSettings(), getLiveRows({ includeTest })]);
  return (
    <div className="space-y-3">
      <ShowTest path="/attendance/live" params={{}} on={includeTest} />
      {/* key: a fresh map state when the switch changes */}
      <LiveMap key={String(includeTest)} initialRows={rows} enabled={settings.liveTrackingEnabled} includeTest={includeTest} />
    </div>
  );
}
