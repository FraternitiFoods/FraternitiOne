import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { ensureDbAwake } from "@/lib/db";
import { closeForgottenDays } from "@/lib/attendance/close-days";
import { saveBreakups } from "@/lib/attendance/breakup-data";
import { purgeOldPhotos, purgeOldPings } from "@/lib/attendance/retention";
import { sendDailySummary } from "@/lib/attendance/daily-summary";
import { ATT_GROUPS } from "@/lib/attendance/groups";
import { istDateKey } from "@/lib/attendance/rules";
import { deleteAttendancePhoto } from "@/lib/attendance/photo-storage";

/**
 * Daily Attendance run (see vercel.json crons, 02:00 IST): closes forgotten days, saves where the hours were spent, deletes selfies older than the retention setting, then emails yesterday's owner report, only if the evening one (/api/cron/attendance-tick) did not go out. Same guard as /api/cron/po-tracking:
 * Vercel Cron sends `Authorization: Bearer <CRON_SECRET>`; with no CRON_SECRET the route refuses to run.
 * Anything finer than daily (presence windows, "missed") is computed on read, not here.
 */
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return NextResponse.json({ error: "CRON_SECRET is not configured." }, { status: 503 });

  const given = request.headers.get("authorization") ?? "";
  const expected = `Bearer ${secret}`;
  const ok = given.length === expected.length && timingSafeEqual(Buffer.from(given), Buffer.from(expected));
  if (!ok) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });

  await ensureDbAwake();
  const { closed } = await closeForgottenDays();
  const photos = await purgeOldPhotos({ deleteObject: deleteAttendancePhoto });
  // Before the points are deleted. If it fails, the unsaved days keep their points and the next run tries again.
  const breakups = await saveBreakups().catch((e) => {
    console.error("[attendance] saving location breakups failed", e);
    return { saved: -1 };
  });
  const pings = await purgeOldPings();
  // The email must never stop the cleanup above (or hide it): a failure is logged and shown in the response.
  const yesterday = istDateKey(new Date(Date.now() - 24 * 3_600_000));
  const summaries: Record<string, "sent" | "skipped" | "failed"> = {};
  for (const group of ATT_GROUPS) {
    try {
      summaries[group] = await sendDailySummary(yesterday, group);
    } catch (e) {
      summaries[group] = "failed";
      console.error("[attendance] daily summary email failed", group, e);
    }
  }
  return NextResponse.json({ ok: true, closedDays: closed, photosPurged: photos.purged, photosFailed: photos.failed, breakupsSaved: breakups.saved, pingsPurged: pings.purged, summary: summaries.SITE, companySummary: summaries.COMPANY });
}
