import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { ensureDbAwake } from "@/lib/db";
import { closeForgottenDays } from "@/lib/attendance/close-days";
import { purgeOldPhotos } from "@/lib/attendance/retention";
import { deleteAttendancePhoto } from "@/lib/attendance/photo-storage";

/**
 * Daily Attendance run (see vercel.json crons, 02:00 IST): closes forgotten days and deletes selfies older than the retention setting. Same guard as /api/cron/po-tracking:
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
  return NextResponse.json({ ok: true, closedDays: closed, photosPurged: photos.purged, photosFailed: photos.failed });
}
