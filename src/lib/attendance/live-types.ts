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
};

export type RoutePoint = { lat: number; lng: number; time: string; kind: string | null };
