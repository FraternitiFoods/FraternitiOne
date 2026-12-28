import "server-only";

import { db } from "@/lib/db";
import { getAppUrl, sendEmail } from "@/lib/email";
import { countPendingReview, getDaysFor } from "./admin-data";
import { buildSummary } from "./daily-summary-text";
import { dbDateOf, isSunday } from "./rules";
import { getAttendanceSettings } from "./settings";

async function summaryFor(dateKey: string) {
  const [{ rows, notYet }, holiday, pendingReview] = await Promise.all([
    getDaysFor(dateKey),
    db.attHoliday.findUnique({ where: { date: dbDateOf(dateKey) }, select: { date: true } }),
    countPendingReview(),
  ]);
  return buildSummary({ dateKey, rows, notYet, offDay: isSunday(dateKey) || !!holiday, pendingReview, reviewUrl: `${getAppUrl()}/attendance/review` });
}

/**
 * Daily owner email about `dateKey`: today from the hourly tick, or yesterday from the 02:00 IST cron when the evening one
 * was missed. Never sent twice for a day (`lastSummaryFor`). Throws if the email provider fails, so the caller can retry.
 */
export async function sendDailySummary(dateKey: string): Promise<"sent" | "skipped"> {
  const settings = await getAttendanceSettings();
  if (!settings.summaryEnabled || settings.summaryEmails.length === 0) return "skipped";
  if (settings.lastSummaryFor && settings.lastSummaryFor.toISOString().slice(0, 10) >= dateKey) return "skipped";
  const mail = await summaryFor(dateKey);
  await sendEmail({ to: settings.summaryEmails, ...mail, idempotencyKey: `att-summary-${dateKey}` });
  await db.attSetting.update({ where: { id: "default" }, data: { lastSummaryFor: dbDateOf(dateKey) } });
  return "sent";
}

/** Settings "Send test to me": the real report for `dateKey`, to one address; records nothing. */
export async function sendTestSummary(to: string, dateKey: string): Promise<void> {
  const mail = await summaryFor(dateKey);
  await sendEmail({ to: [to], ...mail, subject: `[Test] ${mail.subject}` });
}
