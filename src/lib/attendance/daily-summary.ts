import "server-only";

import { db } from "@/lib/db";
import { sendEmail } from "@/lib/email";
import { getDaysFor } from "./admin-data";
import { buildSummary } from "./daily-summary-text";
import { dbDateOf, isSunday, istDateKey } from "./rules";
import { getAttendanceSettings } from "./settings";

export type SummaryResult = { status: "sent" | "skipped"; reason?: "no-recipients" | "already-sent"; dateKey: string };

/**
 * Nightly Admin email about YESTERDAY (the cron runs at 02:00 IST, after forgotten days are closed). A retry of the cron
 * never sends it twice (`lastSummaryFor`). `force` (the Settings "Test email" button) ignores that guard and does not
 * record anything. Throws if Resend fails, so the caller can log it.
 */
export async function sendDailySummary(now: Date = new Date(), opts: { force?: boolean } = {}): Promise<SummaryResult> {
  const dateKey = istDateKey(new Date(now.getTime() - 24 * 3_600_000));
  const settings = await getAttendanceSettings();
  if (settings.summaryEmails.length === 0) return { status: "skipped", reason: "no-recipients", dateKey };
  if (!opts.force && settings.lastSummaryFor && settings.lastSummaryFor.toISOString().slice(0, 10) === dateKey) {
    return { status: "skipped", reason: "already-sent", dateKey };
  }

  const [{ rows, notYet }, holiday] = await Promise.all([getDaysFor(dateKey), db.attHoliday.findUnique({ where: { date: dbDateOf(dateKey) }, select: { date: true } })]);
  const summary = buildSummary({ dateKey, rows, notYet, offDay: isSunday(dateKey) || !!holiday });
  await sendEmail({ to: settings.summaryEmails, subject: summary.subject, text: summary.text, html: summary.html });

  if (!opts.force) await db.attSetting.update({ where: { id: "default" }, data: { lastSummaryFor: dbDateOf(dateKey) } });
  return { status: "sent", dateKey };
}
