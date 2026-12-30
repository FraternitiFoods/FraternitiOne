import "server-only";

import { db } from "@/lib/db";
import { sendEmail } from "@/lib/email";
import { buildAccountsReport } from "./accounts-report-text";
import { monthDateKeys } from "./admin-rules";
import { getDaysBetween, getMonthGrid } from "./admin-data";
import { SETTINGS_ID, type AttGroup } from "./groups";
import { previousMonth } from "./mail-schedule";
import { dbDateOf, istDateKey } from "./rules";
import { getAttendanceSettings } from "./settings";

async function reportFor(month: string, todayKey: string, group: AttGroup) {
  const keys = monthDateKeys(month);
  const [grid, days] = await Promise.all([getMonthGrid(month, todayKey, undefined, { group }), getDaysBetween(keys[0], keys[keys.length - 1], group)]);
  const { csv, filename, ...mail } = buildAccountsReport({ group, month, dateKeys: grid.dateKeys, people: grid.rows, days });
  return { ...mail, attachments: [{ filename, content: Buffer.from(csv, "utf8") }] };
}

/** Last month's report to Accounts, once per month. Throws if the email provider fails, so the next call tries again. */
export async function sendAccountsReport(now: Date = new Date(), group: AttGroup = "SITE"): Promise<void> {
  const settings = await getAttendanceSettings(group);
  const todayKey = istDateKey(now);
  const month = previousMonth(todayKey);
  await sendEmail({ to: settings.accountsEmails, ...(await reportFor(month, todayKey, group)), idempotencyKey: `att-${group === "COMPANY" ? "company-" : ""}accounts-${month}` });
  await db.attSetting.update({ where: { id: SETTINGS_ID[group] }, data: { lastAccountsReportFor: dbDateOf(`${month}-01`) } });
}

/** Settings "Send test to me": this month so far, to one address. */
export async function sendTestAccountsReport(to: string, group: AttGroup = "SITE", now: Date = new Date()): Promise<void> {
  const todayKey = istDateKey(now);
  const mail = await reportFor(todayKey.slice(0, 7), todayKey, group);
  await sendEmail({ to: [to], ...mail, subject: `[Test] ${mail.subject} (so far)` });
}
