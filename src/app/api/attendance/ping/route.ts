import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { ensureDbAwake } from "@/lib/db";
import { getAttendanceSettings } from "@/lib/attendance/settings";
import { createRateLimiter } from "@/lib/onboarding/chat-rate-limit";
import { hashTrackingToken, parsePingBody } from "@/lib/attendance/tracking";
import { findTrackedDay, storeDiag, storePings } from "@/lib/attendance/tracking-store";

/**
 * Live location points from the Android app's background service (no browser, no session cookie: the app may be closed).
 * Auth is the per-day tracking token issued at Check In. 401/403 tell the app to stop tracking for good; 429/5xx mean "try again later".
 */
const limiter = createRateLimiter(30, 60_000);
/** Per IP, checked before anything touches the database: random fake tokens each get their own token bucket, so only this stops junk from waking Neon. Generous because mobile carriers share one IP across many phones. Best effort (in memory, per serverless instance). */
const ipLimiter = createRateLimiter(300, 60_000);
const MAX_BODY_BYTES = 64 * 1024;
const TOKEN_RE = /^Bearer ([A-Za-z0-9_-]{20,100})$/;

const stop = (status: 401 | 403) => NextResponse.json({ ok: false, stop: true }, { status });

export async function POST(request: NextRequest) {
  const m = TOKEN_RE.exec(request.headers.get("authorization") ?? "");
  if (!m) return stop(401);
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  if (!ipLimiter.check(ip)) return NextResponse.json({ ok: false }, { status: 429 });
  if (!limiter.check(hashTrackingToken(m[1]))) return NextResponse.json({ ok: false }, { status: 429 });
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY_BYTES) return NextResponse.json({ ok: false }, { status: 413 });

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }
  const body = parsePingBody(raw);
  if (!body.ok) return NextResponse.json({ ok: false }, { status: 400 });

  await ensureDbAwake();
  const settings = await getAttendanceSettings();
  if (!settings.liveTrackingEnabled) return stop(403);
  const day = await findTrackedDay(m[1]);
  if (!day) return stop(401);

  const now = new Date();
  const stored = body.points.length > 0 ? await storePings(day, body.points, now) : 0;
  if (body.diag) await storeDiag(day.id, body.diag, now);
  return NextResponse.json({ ok: true, stored });
}
