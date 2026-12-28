import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { db, ensureDbAwake } from "@/lib/db";
import { sendAccountsReport } from "@/lib/attendance/accounts-report";
import { sendDailySummary } from "@/lib/attendance/daily-summary";
import { dueMails, type MailKind } from "@/lib/attendance/mail-schedule";
import { sendReminders } from "@/lib/attendance/reminders";
import { dbDateOf, isSunday, istDateKey, istMinutes } from "@/lib/attendance/rules";
import { getAttendanceSettings } from "@/lib/attendance/settings";
import { pushAttendanceSheet } from "@/lib/attendance/sheet-push";

export const maxDuration = 60;

/** The sheet is refreshed between these IST hours; the tick itself also runs a little earlier and later, for the mails. */
const SHEET_FROM_HOUR = 8;
const SHEET_TO_HOUR = 22;

/**
 * Called once at the start of every hour (06:00-23:00 IST) by the Google Sheet's own script (`tick()` in
 * docs/attendance-sheet-receiver.gs): sends the attendance mails that are due, then refreshes the sheet.
 * Guard: `Authorization: Bearer <SHEET_WEBHOOK_SECRET>`, the secret that script already has (CRON_SECRET stays out of the sheet).
 * Each job is independent. If any fails the answer is 502 and the script calls again 5 minutes later; what was already sent is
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
  const [settings, holiday] = await Promise.all([getAttendanceSettings(), db.attHoliday.findUnique({ where: { date: dbDateOf(todayKey) }, select: { date: true } })]);

  const send: Record<MailKind, () => Promise<unknown>> = {
    CHECK_IN: () => sendReminders("CHECK_IN", now),
    CHECK_OUT: () => sendReminders("CHECK_OUT", now),
    SUMMARY: () => sendDailySummary(todayKey),
    ACCOUNTS: () => sendAccountsReport(now),
  };
  const jobs: [string, () => Promise<unknown>][] = dueMails(settings, now, isSunday(todayKey) || !!holiday).map((kind) => [kind, send[kind]]);
  const hour = Math.floor(istMinutes(now) / 60);
  if (hour >= SHEET_FROM_HOUR && hour <= SHEET_TO_HOUR) jobs.push(["SHEET", () => pushAttendanceSheet(now)]);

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
  return NextResponse.json({ ok, results }, { status: ok ? 200 : 502 });
}
