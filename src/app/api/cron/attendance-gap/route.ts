import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { ensureDbAwake } from "@/lib/db";
import { sendGapAlerts } from "@/lib/attendance/gap-alert";

/**
 * Every ~10 minutes, called by the scheduler in .github/workflows/attendance-gap.yml (Vercel's own cron here is daily only).
 * Same guard as /api/cron/attendance: `Authorization: Bearer <CRON_SECRET>`; with no CRON_SECRET the route refuses to run.
 */
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return NextResponse.json({ error: "CRON_SECRET is not configured." }, { status: 503 });

  const given = request.headers.get("authorization") ?? "";
  const expected = `Bearer ${secret}`;
  const ok = given.length === expected.length && timingSafeEqual(Buffer.from(given), Buffer.from(expected));
  if (!ok) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });

  await ensureDbAwake();
  try {
    const site = await sendGapAlerts();
    const company = await sendGapAlerts(new Date(), "COMPANY");
    return NextResponse.json({ ok: true, ...site, company });
  } catch (e) {
    console.error("[attendance] gap alert email failed", e);
    return NextResponse.json({ ok: false, error: "email failed" }, { status: 502 });
  }
}
