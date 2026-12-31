import "server-only";

import { Prisma, type AttDay } from "@prisma/client";
import { db } from "@/lib/db";
import { computeBreakup, readBreakup, type Breakup, type BreakupPoint } from "./breakup";
import { ATT_GROUPS, placeKeyOf } from "./groups";
import { loadPlaces } from "./places-data";
import { getAttendanceSettings } from "./settings";

export const breakupSelect = { id: true, siteId: true, officeId: true, status: true, checkInAt: true, checkOutAt: true, hoursWorked: true, locationBreakup: true } as const;
type BreakupDay = Pick<AttDay, keyof typeof breakupSelect>;
type TrackSettings = { liveTrackingEnabled: boolean; signalGapFlagMinutes: number };

/**
 * One row per day, its points packed as "lat,lng,accuracy,ms;...": a full day of everybody is thousands of points, and one Prisma row
 * per point made Today and Month clearly slower. 5 decimals = 1 m; unknown accuracy counts as exact, as in tracking.ts.
 */
const loadPoints = (dayIds: string[]) => db.$queryRaw<{ dayId: string; packed: string }[]>`
  SELECT "dayId", string_agg(round(lat::numeric, 5) || ',' || round(lng::numeric, 5) || ',' || round(coalesce("accuracyM", 0)::numeric, 1) || ',' || round(extract(epoch FROM "recordedAt") * 1000), ';') AS packed
  FROM "AttLocationPing" WHERE "dayId" IN (${Prisma.join(dayIds)}) GROUP BY "dayId"`;

/** Breakup per day id. Saved ones cost nothing; only days not saved yet (normally just today) read their location points. */
export async function getBreakups(days: readonly BreakupDay[], settings: TrackSettings, now: Date): Promise<Map<string, Breakup | null>> {
  const out = new Map(days.map((d) => [d.id, readBreakup(d.locationBreakup)]));
  const open = days.filter((d) => d.locationBreakup === null && d.checkInAt);
  if (open.length === 0) return out;

  const dayId = { in: open.map((d) => d.id) };
  const siteIds = [...new Set(open.flatMap((d) => d.siteId ?? []))];
  const [pings, events, geos, places] = await Promise.all([
    loadPoints(dayId.in),
    db.attEvent.findMany({ where: { dayId, lat: { not: null }, lng: { not: null } }, select: { dayId: true, lat: true, lng: true, accuracyM: true, serverTime: true } }),
    // The day's own site even when it is no longer active (loadPlaces has active sites only).
    siteIds.length ? db.attSiteGeo.findMany({ where: { siteId: { in: siteIds } }, select: { siteId: true, lat: true, lng: true, radiusM: true, site: { select: { name: true } } } }) : [],
    loadPlaces(),
  ]);
  const points = new Map<string, BreakupPoint[]>(open.map((d) => [d.id, []]));
  for (const { dayId: id, packed } of pings) {
    for (const p of packed.split(";")) {
      const [lat, lng, accuracyM, ms] = p.split(",").map(Number);
      points.get(id)!.push({ lat, lng, accuracyM, at: new Date(ms) });
    }
  }
  const tracked = new Set(pings.map((p) => p.dayId));
  for (const e of events) points.get(e.dayId)!.push({ lat: e.lat!, lng: e.lng!, accuracyM: e.accuracyM, at: e.serverTime });
  const own = new Map([...places, ...geos.map((g) => ({ key: g.siteId, name: g.site.name, lat: g.lat, lng: g.lng, radiusM: g.radiusM }))].map((p) => [p.key, p]));

  for (const d of open) {
    const place = own.get(placeKeyOf(d));
    // A day that was never tracked (tracking off, or typed in by the Admin) says nothing, instead of a false "No signal".
    if (!place || !(tracked.has(d.id) || (settings.liveTrackingEnabled && d.status !== "MANUAL"))) continue;
    out.set(d.id, computeBreakup({ own: place, places, points: points.get(d.id)!, from: d.checkInAt!, to: d.checkOutAt ?? (d.status === "OPEN" ? now : null), gapMinutes: settings.signalGapFlagMinutes, hoursWorked: d.checkOutAt ? d.hoursWorked : null }));
  }
  return out;
}

/** Nightly: saves the breakup of finished days, so it outlives the location points (purgeOldPings only deletes points of saved days). */
export async function saveBreakups(now: Date = new Date(), limit = 200): Promise<{ saved: number }> {
  let saved = 0;
  for (const group of ATT_GROUPS) {
    const [settings, days] = await Promise.all([
      getAttendanceSettings(group),
      db.attDay.findMany({ where: { group, status: { not: "OPEN" }, checkInAt: { not: null }, locationBreakup: { equals: Prisma.DbNull } }, select: breakupSelect, orderBy: { date: "asc" }, take: limit }),
    ]);
    const breakups = await getBreakups(days, settings, now);
    for (const d of days) {
      // The times are part of the filter: if an Admin changed them meanwhile, this result is old and is dropped.
      const r = await db.attDay.updateMany({ where: { id: d.id, checkInAt: d.checkInAt, checkOutAt: d.checkOutAt }, data: { locationBreakup: breakups.get(d.id) ?? false } });
      saved += r.count;
    }
  }
  return { saved };
}
