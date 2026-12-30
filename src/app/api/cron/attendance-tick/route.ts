import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { db, ensureDbAwake } from "@/lib/db";
import { sendAccountsReport } from "@/lib/attendance/accounts-report";
import { ATT_GROUPS, type AttGroup } from "@/lib/attendance/groups";
import { sendDailySummary } from "@/lib/attendance/daily-summary";
import { dueMails, type MailKind } from "@/lib/attendance/mail-schedule";
import { sendReminders } from "@/lib/attendance/reminders";
import { dbDateOf, isSunday, istDateKey, istMinutes } from "@/lib/attendance/rules";
import { getAttendanceSettings } from "@/lib/attendance/settings";
import { pushAttendanceSheet } from "@/lib/attendance/sheet-push";
import { sheetSyncConfigured } from "@/lib/attendance/sheet-sync";

export const maxDuration = 60;

/** The sheet is refreshed between these IST hours; the tick itself also runs a little earlier and later, for the mails. */
const SHEET_FROM_HOUR = 8;
const SHEET_TO_HOUR = 22;

/**
 * Called once at the start of every hour (06:00-23:00 IST) by the Google Sheet's own script (`tick()` in
 * docs/attendance-sheet-receiver.gs): sends the attendance mails that are due, then refreshes the sheet.
 * Guard: `Authorization: Bearer <SHEET_WEBHOOK_SECRET>`, the secret that script already has (CRON_SECRET stays out of the sheet).
 * Supervisors come first, then company employees (own settings, own mails, own sheet). Each job is independent. If any fails the answer is 502 and the script calls again 5 minutes later; what was already sent is
 * stamped in AttSetting, so it is never sent twice.
 */
export async function GET(request: NextRequest) {
  const secret = process.env.SHEET_WEBHOOK_SECRET;
  if (!secret) return NextResponse.json({ error: "SHEET_WEBHOOK_SECRET is not configured." }, { status: 503 });

  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });

  await ensureDbAwake();
  const now = new Date();
  const todayKey = istDateKey(now);
  const isOff = isSunday(todayKey);
  const plans = await Promise.all(
    ATT_GROUPS.map(async (group) => {
      const [settings, holiday] = await Promise.all([getAttendanceSettings(group), db.attHoliday.findUnique({ where: { group_date: { group, date: dbDateOf(todayKey) } }, select: { date: true } })]);
      return { group, due: dueMails(settings, now, isOff || !!holiday) };
    }),
  );

  const send = (group: AttGroup): Record<MailKind, () => Promise<unknown>> => ({
    CHECK_IN: () => sendReminders("CHECK_IN", now, group),
    CHECK_OUT: () => sendReminders("CHECK_OUT", now, group),
    SUMMARY: () => sendDailySummary(todayKey, group),
    ACCOUNTS: () => sendAccountsReport(now, group),
  });
  const label = (group: AttGroup, name: string) => (group === "COMPANY" ? `COMPANY_${name}` : name);
  const jobs = plans.flatMap(({ group, due }): [string, () => Promise<unknown>][] => due.map((kind) => [label(group, kind), send(group)[kind]]));
  const hour = Math.floor(istMinutes(now) / 60);
  const sheets = hour >= SHEET_FROM_HOUR && hour <= SHEET_TO_HOUR;

  const results: Record<string, unknown> = {};
  let ok = true;
  for (const [name, run] of jobs) {
    try {
      results[name] = await run();
    } catch (e) {
      ok = false;
      results[name] = "failed";
      console.error(`[attendance] tick: ${name} failed`, e);
    }
  }
  if (sheets) {
    // Both sheets at the same time. The company one is optional, and its failure never makes the supervisors' tick repeat: the next hour's push fills the gap.
    const push = async (group: AttGroup) => {
      try {
        results[label(group, "SHEET")] = await pushAttendanceSheet(now, group);
      } catch (e) {
        if (group === "SITE") ok = false;
        results[label(group, "SHEET")] = "failed";
        console.error(`[attendance] tick: ${label(group, "SHEET")} failed`, e);
      }
    };
    await Promise.all(ATT_GROUPS.filter((g) => g === "SITE" || sheetSyncConfigured(g)).map(push));
  }
  return NextResponse.json({ ok, results }, { status: ok ? 200 : 502 });
}
