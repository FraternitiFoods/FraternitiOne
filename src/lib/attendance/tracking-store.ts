import "server-only";

import { db } from "@/lib/db";
import type { AttGroup } from "./groups";
import { haversineM } from "./rules";
import { clampRecordedAt, hashTrackingToken, isUsableFix, newTrackingToken, trackingExpired, type PingDiag, type PingPoint } from "./tracking";

/** DB side of live tracking: token lifecycle and storing points. The rules themselves are in tracking.ts. */

/** Mints a fresh token for an open day (replacing any earlier one) and returns the raw token, once. */
export async function issueTrackingToken(dayId: string): Promise<string> {
  const { token, hash } = newTrackingToken();
  await db.attDay.update({ where: { id: dayId }, data: { trackingTokenHash: hash } });
  return token;
}

export async function clearTrackingToken(dayId: string): Promise<void> {
  await db.attDay.updateMany({ where: { id: dayId }, data: { trackingTokenHash: null } });
}

/** The still-open, still-active day a token belongs to, or null (wrong token, checked out, day closed, supervisor disabled). */
export async function findTrackedDay(token: string, now: Date = new Date()) {
  const day = await db.attDay.findUnique({
    where: { trackingTokenHash: hashTrackingToken(token) },
    select: { id: true, group: true, siteId: true, officeId: true, status: true, checkInAt: true, checkOutAt: true, lastPingAt: true, user: { select: { isActive: true } } },
  });
  if (!day || !day.checkInAt || day.checkOutAt || day.status !== "OPEN" || !day.user.isActive) return null;
  if (trackingExpired(day.checkInAt, now)) return null; // forgotten Check Out: the app is told to stop
  return { id: day.id, group: day.group, siteId: day.siteId, officeId: day.officeId, checkInAt: day.checkInAt, lastPingAt: day.lastPingAt };
}

/** What the phone says about itself (last GPS fix, last error, app version). Kept on the day so the Admin can see why there are no points. */
export async function storeDiag(dayId: string, diag: PingDiag, now: Date): Promise<void> {
  const fixAt = diag.fixAtMs ? new Date(Math.min(diag.fixAtMs, now.getTime())) : null; // never in the future
  await db.attDay.update({
    where: { id: dayId },
    data: { trackerDiagAt: now, trackerDiag: diag.error, trackerAppVersion: diag.appVersion, ...(fixAt ? { trackerFixAt: fixAt } : {}) },
  });
}

/** Stores a batch (a retry of the same point is ignored) and moves the day's "latest point" forward. Returns how many were kept. */
export async function storePings(day: { id: string; group: AttGroup; siteId: string | null; officeId: string | null; checkInAt: Date; lastPingAt: Date | null }, points: PingPoint[], now: Date): Promise<number> {
  const geo = day.officeId ? await db.attPlace.findUnique({ where: { id: day.officeId } }) : await db.attSiteGeo.findUnique({ where: { siteId: day.siteId ?? "" } });
  const rows = points
    .map((p) => ({ p, recordedAt: clampRecordedAt(p.t, now.getTime(), day.checkInAt.getTime()) }))
    .flatMap(({ p, recordedAt }) =>
      recordedAt
        ? [
            {
              dayId: day.id,
              lat: p.lat,
              lng: p.lng,
              accuracyM: p.accuracyM,
              distanceFromSiteM: geo ? Math.round(haversineM(geo, p)) : null,
              recordedAt,
              simulated: p.simulated,
              kind: p.kind,
            },
          ]
        : [],
    )
    .sort((a, b) => a.recordedAt.getTime() - b.recordedAt.getTime());
  if (rows.length === 0) return 0;

  const created = await db.attLocationPing.createMany({ data: rows, skipDuplicates: true });
  const newest = rows[rows.length - 1];
  const fake = rows.some((r) => r.simulated);
  const advance = !day.lastPingAt || newest.recordedAt.getTime() > day.lastPingAt.getTime();
  // "Phone is alive" (lastPingAt) follows every point; the position only follows points accurate enough to trust (a 500 m network guess must not flag someone as away).
  const position = [...rows].reverse().find((r) => isUsableFix(r.accuracyM));
  await db.attDay.update({
    where: { id: day.id },
    data: {
      ...(advance ? { lastPingAt: newest.recordedAt } : {}),
      ...(advance && position ? { lastLat: position.lat, lastLng: position.lng, lastAccuracyM: position.accuracyM, lastDistanceM: position.distanceFromSiteM } : {}),
      ...(fake ? { fakeGpsSeen: true } : {}),
    },
  });
  return created.count;
}
