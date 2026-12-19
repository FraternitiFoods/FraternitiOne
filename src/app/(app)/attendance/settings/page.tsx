import { requireAttendanceAdmin } from "@/lib/attendance/access";
import { getAttendanceSettings, windowsOf } from "@/lib/attendance/settings";
import { db } from "@/lib/db";
import { HolidaysEditor } from "../_components/holidays-editor";
import { SettingsForm } from "../_components/settings-form";

export default async function AttendanceSettingsPage() {
  await requireAttendanceAdmin();
  const [s, holidays] = await Promise.all([getAttendanceSettings(), db.attHoliday.findMany({ orderBy: { date: "desc" }, take: 60 })]);
  return (
    <div className="space-y-5">
    <SettingsForm
      initial={{
        shiftStart: s.shiftStart,
        lateAfterMinutes: s.lateAfterMinutes,
        halfDayMinHours: s.halfDayMinHours,
        fullDayMinHours: s.fullDayMinHours,
        radiusDefaultM: s.radiusDefaultM,
        weakGpsAccuracyM: s.weakGpsAccuracyM,
        photoRetentionDays: s.photoRetentionDays,
        selfieRequired: s.selfieRequired,
        deviceLock: s.deviceLock,
        allowWithoutLocation: s.allowWithoutLocation,
        adminCanMark: s.adminCanMark,
        liveTrackingEnabled: s.liveTrackingEnabled,
        presenceWindows: windowsOf(s.presenceWindows),
        summaryEmails: s.summaryEmails,
      }}
    />
    <HolidaysEditor holidays={[...holidays].reverse().map((h) => ({ dateKey: h.date.toISOString().slice(0, 10), label: h.label }))} />
    </div>
  );
}
