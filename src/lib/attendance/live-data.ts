import "server-only";

import { db } from "@/lib/db";
import type { LiveRow, RoutePoint } from "./live-types";
import { istClock } from "./rules";
import { getAttendanceSettings } from "./settings";
import { locate } from "./places";
import { loadPlaces } from "./places-data";
import { ago, MAX_TRACKING_HOURS, trackerNote } from "./tracking";

/** Everyone who is checked in with tracking right now, with their last known point. Read-only, computed per request. */
export async function getLiveRows(opts: { includeTest?: boolean } = {}, now: Date = new Date()): Promise<LiveRow[]> {
  const settings = await getAttendanceSettings();
  if (!settings.liveTrackingEnabled) return [];
  const days = await db.attDay.findMany({
    where: { status: "OPEN", checkOutAt: null, checkInAt: { gte: new Date(now.getTime() - MAX_TRACKING_HOURS * 3_600_000) }, trackingTokenHash: { not: null }, ...(opts.includeTest ? {} : { user: { isTestSupervisor: false } }) },
    select: {
      id: true, userId: true, siteId: true, checkInAt: true, lastLat: true, lastLng: true, lastDistanceM: true, lastAccuracyM: true, lastPingAt: true, fakeGpsSeen: true, trackerFixAt: true, trackerDiag: true, trackerDiagAt: true, trackerAppVersion: true,
      user: { select: { name: true, username: true } }, site: { select: { name: true } },
    },
    orderBy: { checkInAt: "asc" },
  });
  const geos = await db.attSiteGeo.findMany({ where: { siteId: { in: [...new Set(days.map((d) => d.siteId))] } }, select: { siteId: true, lat: true, lng: true, radiusM: true } });
  const places = days.length ? await loadPlaces() : [];
  const geoBySite = new Map(geos.map((g) => [g.siteId, g]));
  return days.map((d) => {
    const geo = geoBySite.get(d.siteId) ?? null;
    const where = locate({
      last: d.lastLat != null && d.lastLng != null ? { lat: d.lastLat, lng: d.lastLng } : null,
      own: geo ? { key: d.siteId, name: d.site.name, lat: geo.lat, lng: geo.lng, radiusM: geo.radiusM } : null,
      places, distanceM: d.lastDistanceM, accuracyM: d.lastAccuracyM, lastPingAt: d.lastPingAt, checkInAt: d.checkInAt, now, gapMinutes: settings.signalGapFlagMinutes,
    });
    return {
      dayId: d.id,
      userId: d.userId,
      name: d.user.name,
      mobile: d.user.username ?? "",
      siteId: d.siteId,
      siteName: d.site.name,
      site: geo ? { lat: geo.lat, lng: geo.lng, radiusM: geo.radiusM } : null,
      last: d.lastLat != null && d.lastLng != null ? { lat: d.lastLat, lng: d.lastLng } : null,
      distanceM: d.lastDistanceM,
      lastSeenClock: d.lastPingAt ? istClock(d.lastPingAt) : null,
      ago: ago(d.lastPingAt, now),
      status: where.status,
      place: where.place,
      checkInClock: d.checkInAt ? istClock(d.checkInAt) : "",
      fakeGps: d.fakeGpsSeen,
      phoneNote: trackerNote({ diagAt: d.trackerDiagAt, fixAt: d.trackerFixAt, diag: d.trackerDiag, appVersion: d.trackerAppVersion, now }),
    };
  });
}

/** One day's breadcrumb trail, oldest first (capped: a very long day is thinned, not cut off at the end). */
export async function getRoute(dayId: string): Promise<RoutePoint[]> {
  const rows = await db.attLocationPing.findMany({ where: { dayId }, select: { lat: true, lng: true, recordedAt: true, kind: true }, orderBy: { recordedAt: "asc" }, take: 5000 });
  const step = Math.max(1, Math.ceil(rows.length / 1500));
  return rows.filter((_, i) => i % step === 0 || i === rows.length - 1).map((r) => ({ lat: r.lat, lng: r.lng, time: istClock(r.recordedAt), kind: r.kind }));
}
