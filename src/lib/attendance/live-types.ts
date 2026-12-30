import type { TrackingStatus } from "./tracking";

/** What the Live Map screen and /api/attendance/live exchange. No server-only code here: the browser imports these types. */
export type LiveRow = {
  dayId: string;
  userId: string;
  name: string;
  mobile: string;
  siteId: string;
  siteName: string;
  site: { lat: number; lng: number; radiusM: number } | null;
  last: { lat: number; lng: number } | null;
  distanceM: number | null;
  lastSeenClock: string | null;
  ago: string;
  status: TrackingStatus;
  checkInClock: string;
  fakeGps: boolean;
  /** The saved place (own site, another site, office ...) the last point is in; null = not a known place. */
  place: { key: string; name: string; lat: number; lng: number; radiusM: number } | null;
  /** What the phone reported about itself (last GPS fix, last error); null when it never reported. */
  phoneNote: string | null;
};

export type RoutePoint = { lat: number; lng: number; time: string; kind: string | null };
