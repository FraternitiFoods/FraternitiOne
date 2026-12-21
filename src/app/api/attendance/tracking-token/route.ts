import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/session";
import { ensureDbAwake } from "@/lib/db";
import { canUseAttendance } from "@/lib/attendance/access";
import { findActiveDay } from "@/lib/attendance/day-state";
import { getAttendanceSettings } from "@/lib/attendance/settings";
import { trackingExpired } from "@/lib/attendance/tracking";
import { issueTrackingToken } from "@/lib/attendance/tracking-store";

/**
 * Re-issues the tracking token for the signed-in supervisor's open day. Used by the Android app when it is checked in but the
 * tracker is not running (phone restarted, app reinstalled, Android killed the service). Replaces the older token.
 */
export async function POST() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ ok: false }, { status: 401 });
  if (!canUseAttendance(user) || user.role !== "SITE_SUPERVISOR") return NextResponse.json({ ok: false }, { status: 403 });

  await ensureDbAwake();
  const settings = await getAttendanceSettings();
  if (!settings.liveTrackingEnabled) return NextResponse.json({ ok: false, message: "Live tracking is off." }, { status: 409 });
  const now = new Date();
  const day = await findActiveDay(user.id, now);
  if (!day || !day.checkInAt || day.checkOutAt) return NextResponse.json({ ok: false, message: "Not checked in." }, { status: 409 });
  if (trackingExpired(day.checkInAt, now)) return NextResponse.json({ ok: false, message: "Tracking ended (over 14 hours since Check In)." }, { status: 409 });
  return NextResponse.json({ ok: true, trackingToken: await issueTrackingToken(day.id) });
}
