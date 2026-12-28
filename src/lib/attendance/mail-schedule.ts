import { istDateKey, istMinutes } from "./rules";

/**
 * Which attendance mails are due right now. Pure: the caller sends them and stamps the "last sent" date.
 * The clock is the Google Sheet script, which calls /api/cron/attendance-tick once at the start of every hour.
 */

export type MailKind = "CHECK_IN" | "CHECK_OUT" | "SUMMARY" | "ACCOUNTS";

export type MailSettings = {
  summaryEnabled: boolean;
  summaryHour: number;
  summaryEmails: readonly string[];
  lastSummaryFor: Date | null;
  remindersEnabled: boolean;
  checkInReminderHour: number;
  checkOutReminderHour: number;
  lastCheckInReminderFor: Date | null;
  lastCheckOutReminderFor: Date | null;
  accountsReportEnabled: boolean;
  accountsEmails: readonly string[];
  lastAccountsReportFor: Date | null;
};

/** The script only calls the site between these IST hours, so only these can be picked in Settings. */
export const FIRST_MAIL_HOUR = 6;
export const LAST_MAIL_HOUR = 23;
/** A reminder that could not go out on time is dropped after this: "check in" at lunch time helps nobody. */
const REMINDER_WINDOW_HOURS = 2;
export const ACCOUNTS_HOUR = 9;
/** If the 1st fails (mail provider down), keep trying until this day of the month. */
const ACCOUNTS_LAST_DAY = 5;

const keyOf = (d: Date | null) => d?.toISOString().slice(0, 10) ?? "";

/** "2026-01-05" -> "2025-12". */
export function previousMonth(todayKey: string): string {
  const [y, m] = todayKey.split("-").map(Number);
  return new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 7);
}

/** `offDay` = Sunday or a holiday: no morning reminder. The evening one still goes to whoever is checked in. */
export function dueMails(s: MailSettings, now: Date, offDay: boolean): MailKind[] {
  const today = istDateKey(now);
  const hour = Math.floor(istMinutes(now) / 60);
  const inWindow = (start: number) => hour >= start && hour < start + REMINDER_WINDOW_HOURS;
  const due: MailKind[] = [];

  if (s.remindersEnabled && !offDay && inWindow(s.checkInReminderHour) && keyOf(s.lastCheckInReminderFor) !== today) due.push("CHECK_IN");
  if (s.remindersEnabled && inWindow(s.checkOutReminderHour) && keyOf(s.lastCheckOutReminderFor) !== today) due.push("CHECK_OUT");
  if (s.summaryEnabled && s.summaryEmails.length > 0 && hour >= s.summaryHour && keyOf(s.lastSummaryFor) !== today) due.push("SUMMARY");
  if (
    s.accountsReportEnabled &&
    s.accountsEmails.length > 0 &&
    Number(today.slice(8)) <= ACCOUNTS_LAST_DAY &&
    hour >= ACCOUNTS_HOUR &&
    keyOf(s.lastAccountsReportFor) !== `${previousMonth(today)}-01`
  ) {
    due.push("ACCOUNTS");
  }
  return due;
}
