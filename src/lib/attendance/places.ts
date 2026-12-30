import { haversineM, type LatLng } from "./rules";
import { trackingStatus, type TrackingInput, type TrackingStatus } from "./tracking";

/** Pure rule for "which saved place is this point in". No DB: unit-tested. `key` is the site id, or "place:<id>" for Other Locations. */
export type Place = LatLng & { key: string; name: string; radiusM: number };

/** The check-in site wins when the point is inside it; otherwise the nearest saved place whose circle holds the point. */
export function placeOf(point: LatLng, ownKey: string, places: readonly Place[]): Place | null {
  const inside = places.map((place) => ({ place, d: haversineM(place, point) })).filter((x) => x.d <= x.place.radiusM);
  const own = inside.find((x) => x.place.key === ownKey);
  if (own) return own.place;
  return inside.sort((a, b) => a.d - b.d)[0]?.place ?? null;
}

export type LocateInput = Omit<TrackingInput, "radiusM"> & { last: LatLng | null; own: Place | null; places: readonly Place[] };

/**
 * Tracking status + the saved place of the last point. Another place needs the point really inside its circle (naming the wrong
 * place is worse than showing metres); only the own site gets the GPS-error allowance of trackingStatus. SIGNAL_LOST stays
 * SIGNAL_LOST, and `place` then means "last seen at".
 */
export function locate(i: LocateInput): { status: TrackingStatus; place: Place | null } {
  const status = trackingStatus({ ...i, radiusM: i.own?.radiusM ?? null });
  if (!i.last || !i.lastPingAt) return { status, place: null };
  const known = i.own && !i.places.some((p) => p.key === i.own!.key) ? [...i.places, i.own] : i.places; // own site may be inactive by now
  const place = placeOf(i.last, i.own?.key ?? "", known);
  if (status === "SIGNAL_LOST") return { status, place };
  if (place) return { status: place.key === i.own?.key ? "ON_SITE" : "AT_PLACE", place };
  return { status, place: status === "ON_SITE" ? i.own : null };
}
