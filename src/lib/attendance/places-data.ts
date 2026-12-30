import "server-only";

import { db } from "@/lib/db";
import type { Place } from "./places";

/** Every saved place a supervisor can be "at": active sites with a GPS point + Other Locations. */
export async function loadPlaces(): Promise<Place[]> {
  const [sites, others] = await Promise.all([
    db.attSiteGeo.findMany({ where: { site: { isActive: true } }, select: { siteId: true, lat: true, lng: true, radiusM: true, site: { select: { name: true } } } }),
    db.attPlace.findMany({ select: { id: true, name: true, lat: true, lng: true, radiusM: true } }),
  ]);
  return [
    ...sites.map((s) => ({ key: s.siteId, name: s.site.name, lat: s.lat, lng: s.lng, radiusM: s.radiusM })),
    ...others.map((p) => ({ key: `place:${p.id}`, name: p.name, lat: p.lat, lng: p.lng, radiusM: p.radiusM })),
  ];
}
