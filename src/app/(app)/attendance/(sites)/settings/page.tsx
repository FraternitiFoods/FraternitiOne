import { requireAttendanceAdmin } from "@/lib/attendance/access";
import { getAttendanceSettings, windowsOf } from "@/lib/attendance/settings";
import { hasRealEmail } from "@/lib/attendance/mobile";
import { db } from "@/lib/db";
import { HolidaysEditor } from "../../_components/holidays-editor";
import { EmailSettings } from "../../_components/email-settings";
import { SettingsForm } from "../../_components/settings-form";

export default async function AttendanceSettingsPage() {
  const admin = await requireAttendanceAdmin();
  const [s, holidays, supervisors] = await Promise.all([getAttendanceSettings(), db.attHoliday.findMany({ where: { group: "SITE" }, orderBy: { date: "desc" }, take: 60 }),
    db.user.findMany({ where: { role: "SITE_SUPERVISOR", isActive: true, isTestSupervisor: false }, select: { name: true, email: true }, orderBy: { name: "asc" } }),
  ]);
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
      }}
    />
    <EmailSettings
      myEmail={admin.email}
      noEmailNames={supervisors.filter((u) => !hasRealEmail(u.email)).map((u) => u.name)}
      initial={{
        summaryEnabled: s.summaryEnabled,
        summaryHour: s.summaryHour,
        summaryEmails: s.summaryEmails,
        remindersEnabled: s.remindersEnabled,
        checkInReminderHour: s.checkInReminderHour,
        checkOutReminderHour: s.checkOutReminderHour,
        accountsReportEnabled: s.accountsReportEnabled,
        accountsEmails: s.accountsEmails,
      }}
    />
    <HolidaysEditor holidays={[...holidays].reverse().map((h) => ({ dateKey: h.date.toISOString().slice(0, 10), label: h.label }))} />
    </div>
  );
}
