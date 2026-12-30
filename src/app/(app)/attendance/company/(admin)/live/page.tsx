import { requireCompanyViewer } from "@/lib/attendance/access";
import { getLiveRows } from "@/lib/attendance/live-data";
import { getAttendanceSettings } from "@/lib/attendance/settings";
import { COMPANY_ATTENDANCE_PATH } from "@/lib/role-access";
import { LiveMap } from "../../../_components/live-map";
import { ShowTest } from "../../../_components/show-test";

export default async function CompanyLivePage({ searchParams }: { searchParams: Promise<{ test?: string }> }) {
  await requireCompanyViewer();
  const includeTest = (await searchParams).test === "1";
  const [settings, rows] = await Promise.all([getAttendanceSettings("COMPANY"), getLiveRows({ includeTest, group: "COMPANY" })]);
  return (
    <div className="space-y-3">
      <ShowTest path={`${COMPANY_ATTENDANCE_PATH}/live`} params={{}} on={includeTest} />
      <LiveMap key={String(includeTest)} initialRows={rows} enabled={settings.liveTrackingEnabled} includeTest={includeTest} group="COMPANY" />
    </div>
  );
}
