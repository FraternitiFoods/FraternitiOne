import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { runTrackingJobs } from "@/lib/po-tracking-jobs";
import { ensureDbAwake } from "@/lib/db";

/**
 * Daily PO tracking run (see vercel.json crons). Vercel Cron calls this with
 * `Authorization: Bearer <CRON_SECRET>`; anything else is rejected. With no
 * CRON_SECRET configured the route refuses to run at all (it never runs open).
 * Emails are LOG_ONLY unless an Admin switched Tracking settings to LIVE.
 */
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return NextResponse.json({ error: "CRON_SECRET is not configured." }, { status: 503 });

  const given = request.headers.get("authorization") ?? "";
  const expected = `Bearer ${secret}`;
  const ok = given.length === expected.length && timingSafeEqual(Buffer.from(given), Buffer.from(expected));
  if (!ok) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });

  await ensureDbAwake(); // the nightly run usually hits a sleeping Neon compute
  const summary = await runTrackingJobs();
  return NextResponse.json({ ok: true, ...summary });
}
