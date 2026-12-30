import "server-only";

import { db } from "@/lib/db";
import { getAppUrl, sendEmail } from "@/lib/email";
import { countPendingReview, getDaysFor } from "./admin-data";
import { buildSummary } from "./daily-summary-text";
import { GROUP_PATH, SETTINGS_ID, type AttGroup } from "./groups";
import { dbDateOf, isSunday } from "./rules";
import { getAttendanceSettings } from "./settings";

async function summaryFor(dateKey: string, group: AttGroup) {
  const [{ rows, notYet, onLeave }, holiday, pendingReview] = await Promise.all([
    getDaysFor(dateKey, undefined, { group }),
    db.attHoliday.findUnique({ where: { group_date: { group, date: dbDateOf(dateKey) } }, select: { date: true } }),
    countPendingReview(group),
  ]);
  return buildSummary({ group, dateKey, rows, notYet, onLeave, offDay: isSunday(dateKey) || !!holiday, pendingReview, reviewUrl: `${getAppUrl()}${GROUP_PATH[group]}/review` });
}

/**
 * Daily owner email about `dateKey`: today from the hourly tick, or yesterday from the 02:00 IST cron when the evening one
 * was missed. Never sent twice for a day (`lastSummaryFor`). Throws if the email provider fails, so the caller can retry.
 */
export async function sendDailySummary(dateKey: string, group: AttGroup = "SITE"): Promise<"sent" | "skipped"> {
  const settings = await getAttendanceSettings(group);
  if (!settings.summaryEnabled || settings.summaryEmails.length === 0) return "skipped";
  if (settings.lastSummaryFor && settings.lastSummaryFor.toISOString().slice(0, 10) >= dateKey) return "skipped";
  const mail = await summaryFor(dateKey, group);
  await sendEmail({ to: settings.summaryEmails, ...mail, idempotencyKey: `att-${group === "COMPANY" ? "company-" : ""}summary-${dateKey}` });
  await db.attSetting.update({ where: { id: SETTINGS_ID[group] }, data: { lastSummaryFor: dbDateOf(dateKey) } });
  return "sent";
}

/** Settings "Send test to me": the real report for `dateKey`, to one address; records nothing. */
export async function sendTestSummary(to: string, dateKey: string, group: AttGroup = "SITE"): Promise<void> {
  const mail = await summaryFor(dateKey, group);
  await sendEmail({ to: [to], ...mail, subject: `[Test] ${mail.subject}` });
}
