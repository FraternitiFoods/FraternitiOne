import "server-only";

import { db } from "@/lib/db";
import { haversineM } from "./rules";
import { clampRecordedAt, hashTrackingToken, newTrackingToken, type PingPoint } from "./tracking";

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
export async function findTrackedDay(token: string) {
  const day = await db.attDay.findUnique({
    where: { trackingTokenHash: hashTrackingToken(token) },
    select: { id: true, siteId: true, status: true, checkInAt: true, checkOutAt: true, lastPingAt: true, user: { select: { isActive: true } } },
  });
  if (!day || !day.checkInAt || day.checkOutAt || day.status !== "OPEN" || !day.user.isActive) return null;
  return { id: day.id, siteId: day.siteId, checkInAt: day.checkInAt, lastPingAt: day.lastPingAt };
}

/** Stores a batch (a retry of the same point is ignored) and moves the day's "latest point" forward. Returns how many were kept. */
export async function storePings(day: { id: string; siteId: string; checkInAt: Date; lastPingAt: Date | null }, points: PingPoint[], now: Date): Promise<number> {
  const geo = await db.attSiteGeo.findUnique({ where: { siteId: day.siteId } });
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
  await db.attDay.update({
    where: { id: day.id },
    data: {
      ...(advance ? { lastLat: newest.lat, lastLng: newest.lng, lastAccuracyM: newest.accuracyM, lastDistanceM: newest.distanceFromSiteM, lastPingAt: newest.recordedAt } : {}),
      ...(fake ? { fakeGpsSeen: true } : {}),
    },
  });
  return created.count;
}
