import "server-only";

import { db } from "@/lib/db";
import { sendEmail } from "@/lib/email";
import { buildAccountsReport } from "./accounts-report-text";
import { getDaysBetween, getMonthGrid } from "./admin-data";
import { previousMonth } from "./mail-schedule";
import { dbDateOf, istDateKey } from "./rules";
import { getAttendanceSettings } from "./settings";

async function reportFor(month: string, todayKey: string) {
  const grid = await getMonthGrid(month, todayKey);
  const days = await getDaysBetween(grid.dateKeys[0], grid.dateKeys[grid.dateKeys.length - 1]);
  const { csv, filename, ...mail } = buildAccountsReport({ month, dateKeys: grid.dateKeys, people: grid.rows, days });
  return { ...mail, attachments: [{ filename, content: Buffer.from(csv, "utf8") }] };
}

/** Last month's report to Accounts, once per month. Throws if the email provider fails, so the next call tries again. */
export async function sendAccountsReport(now: Date = new Date()): Promise<void> {
  const settings = await getAttendanceSettings();
  const todayKey = istDateKey(now);
  const month = previousMonth(todayKey);
  await sendEmail({ to: settings.accountsEmails, ...(await reportFor(month, todayKey)), idempotencyKey: `att-accounts-${month}` });
  await db.attSetting.update({ where: { id: "default" }, data: { lastAccountsReportFor: dbDateOf(`${month}-01`) } });
}

/** Settings "Send test to me": this month so far, to one address. */
export async function sendTestAccountsReport(to: string, now: Date = new Date()): Promise<void> {
  const todayKey = istDateKey(now);
  const mail = await reportFor(todayKey.slice(0, 7), todayKey);
  await sendEmail({ to: [to], ...mail, subject: `[Test] ${mail.subject} (so far)` });
}
