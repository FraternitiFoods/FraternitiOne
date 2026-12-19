/**
 * Pure attendance rules (docs/attendance-plan.md sections 4, 9, 13). No DB, no server-only: unit-tested and
 * usable from scripts. Everything date-related is Asia/Kolkata; the server clock is the only clock.
 */

export type LatLng = { lat: number; lng: number };

export const EVENT_FLAGS = {
  OUTSIDE: "Outside site",
  WEAK_GPS: "Weak GPS",
  NO_SITE_GEO: "Site location not set",
  NO_LOCATION: "No location",
  TELEPORT: "Teleport",
  DIFFERENT_PHONE: "Different phone",
  OTHER_USER_PHONE: "Phone of another user",
  PHOTO_NOT_LIVE: "Photo not live",
  CHECKOUT_OTHER_SITE: "Checkout at other site",
  LATE_CHECKOUT: "Late checkout",
  NO_CHECKOUT: "No checkout",
  HOLIDAY_WORK: "Holiday work",
  MISSED_PRESENCE: "Missed presence check",
  FAKE_GPS: "Fake GPS",
  TRACKING_GAP: "Tracking gap",
} as const;

/** Flags that put a day in the Admin review queue. (Weak GPS and Holiday work only inform.) */
const REVIEW_FLAGS: ReadonlySet<string> = new Set([
  EVENT_FLAGS.OUTSIDE,
  EVENT_FLAGS.NO_SITE_GEO,
  EVENT_FLAGS.NO_LOCATION,
  EVENT_FLAGS.TELEPORT,
  EVENT_FLAGS.OTHER_USER_PHONE,
  EVENT_FLAGS.PHOTO_NOT_LIVE,
  EVENT_FLAGS.CHECKOUT_OTHER_SITE,
  EVENT_FLAGS.LATE_CHECKOUT,
  EVENT_FLAGS.NO_CHECKOUT,
  EVENT_FLAGS.MISSED_PRESENCE,
]);

export function needsReview(flags: readonly string[]): boolean {
  return flags.some((f) => REVIEW_FLAGS.has(f));
}

/** Great-circle distance in metres. */
export function haversineM(a: LatLng, b: LatLng): number {
  const R = 6371008.8;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export type GeoEvaluation = { distanceM: number | null; flags: string[] };

/** Distance to the site + the location flags. Never blocks: a flag only marks the row for Admin. */
export function evaluateLocation(params: {
  site: (LatLng & { radiusM: number }) | null;
  point: LatLng | null;
  accuracyM: number | null;
  weakGpsAccuracyM: number;
}): GeoEvaluation {
  const flags: string[] = [];
  const { site, point, accuracyM, weakGpsAccuracyM } = params;
  if (!point) return { distanceM: null, flags: [EVENT_FLAGS.NO_LOCATION] };
  if (accuracyM !== null && accuracyM > weakGpsAccuracyM) flags.push(EVENT_FLAGS.WEAK_GPS);
  if (!site) {
    flags.push(EVENT_FLAGS.NO_SITE_GEO);
    return { distanceM: null, flags };
  }
  const distanceM = haversineM(site, point);
  if (distanceM > site.radiusM) flags.push(EVENT_FLAGS.OUTSIDE);
  return { distanceM: Math.round(distanceM), flags };
}

export const TELEPORT_KMH = 150;

/** Cheap spoof check: the speed implied between two consecutive events of the same day is impossible. */
export function isTeleport(prev: (LatLng & { at: Date }) | null, cur: LatLng & { at: Date }): boolean {
  if (!prev) return false;
  const metres = haversineM(prev, cur);
  if (metres < 1000) return false; // GPS noise, not travel
  const hours = (cur.at.getTime() - prev.at.getTime()) / 3_600_000;
  if (hours <= 0) return true;
  return metres / 1000 / hours > TELEPORT_KMH;
}

// ---- Asia/Kolkata time helpers (IST has no DST, fixed +05:30) ----
const IST_OFFSET_MS = 330 * 60_000;

/** "2026-12-16" for the IST calendar date of an instant. */
export function istDateKey(at: Date): string {
  return new Date(at.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
}

/** Minutes since IST midnight. */
export function istMinutes(at: Date): number {
  const d = new Date(at.getTime() + IST_OFFSET_MS);
  return d.getUTCHours() * 60 + d.getUTCMinutes();
}

/** "HH:MM" in IST, for showing a time to people. */
export function istClock(at: Date): string {
  const m = istMinutes(at);
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

/** Date column value (UTC midnight of the IST calendar date) for `@db.Date`. */
export function dbDateOf(key: string): Date {
  return new Date(`${key}T00:00:00.000Z`);
}

/** "YYYY-MM-DD" that is a real calendar date (rejects 2026-13-40 and 2026-02-30). */
export function isValidDateKey(key: unknown): key is string {
  if (typeof key !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(key)) return false;
  const d = dbDateOf(key);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === key;
}

export function isSunday(key: string): boolean {
  return dbDateOf(key).getUTCDay() === 0;
}

const hhmm = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));

export function isLate(checkIn: Date, shiftStart: string, lateAfterMinutes: number): boolean {
  return istMinutes(checkIn) > hhmm(shiftStart) + lateAfterMinutes;
}

/** "3 घंटे 20 मिनट" for the Check Out confirm screen (display only; the server clock decides the real hours). */
export function formatElapsed(ms: number): [string, string] {
  const total = Math.max(0, Math.floor(ms / 60_000));
  const h = Math.floor(total / 60);
  const m = total % 60;
  return [`${h} घंटे ${m} मिनट`, `${h} h ${m} min`];
}

export type DayType ="FULL" | "HALF" | "SHORT" | "ABSENT";

export function computeDay(params: { checkIn: Date; checkOut: Date; halfDayMinHours: number; fullDayMinHours: number }): { hoursWorked: number; dayType: DayType } {
  const hours = Math.max(0, (params.checkOut.getTime() - params.checkIn.getTime()) / 3_600_000);
  const hoursWorked = Math.round(hours * 100) / 100;
  const dayType: DayType = hours >= params.fullDayMinHours ? "FULL" : hours >= params.halfDayMinHours ? "HALF" : hours > 0 ? "SHORT" : "ABSENT";
  return { hoursWorked, dayType };
}

export type NextAction = "CHECK_IN" | "PRESENCE" | "CHECK_OUT" | "DONE";

/**
 * What the one big button on the supervisor home does next. While a presence window is open and not yet done, the
 * Presence Check comes first; right after it the button goes back to Check Out.
 */
export function nextAction(day: { checkInAt: Date | null; checkOutAt: Date | null } | null, presenceOpen = false): NextAction {
  if (!day || !day.checkInAt) return "CHECK_IN";
  if (day.checkOutAt) return "DONE";
  return presenceOpen ? "PRESENCE" : "CHECK_OUT";
}

// ---- Presence windows (docs/attendance-plan.md section 9). Computed lazily on read: no cron needed. ----
export type PresenceWindow = { start: string; end: string };
export type WindowState = "NOT_REQUIRED" | "UPCOMING" | "OPEN" | "DONE" | "MISSED";
export type WindowStatus = { index: number; start: string; end: string; state: WindowState };

/** The instant of "HH:MM" IST on an IST date key. */
export function istInstant(dateKey: string, hhmmText: string): Date {
  return new Date(`${dateKey}T${hhmmText}:00+05:30`);
}

/**
 * State of every window of one day. A window only counts when the supervisor was already checked in when it started
 * (checking in during the window covers it) and had not left before it ended. `presenceIdx` = windowIndex of the
 * PRESENCE events that exist. A window that fully elapsed while checked in, without a presence event, is MISSED.
 */
export function windowStatuses(params: {
  dateKey: string;
  now: Date;
  windows: readonly PresenceWindow[];
  checkInAt: Date | null;
  checkOutAt: Date | null;
  presenceIdx: readonly number[];
}): WindowStatus[] {
  const { dateKey, now, checkInAt, checkOutAt } = params;
  return params.windows.map((w, index) => {
    const base = { index, start: w.start, end: w.end };
    if (params.presenceIdx.includes(index)) return { ...base, state: "DONE" as const };
    const startAt = istInstant(dateKey, w.start);
    const endAt = istInstant(dateKey, w.end);
    if (!checkInAt || checkInAt >= startAt) return { ...base, state: "NOT_REQUIRED" as const };
    if (checkOutAt && checkOutAt < endAt) return { ...base, state: "NOT_REQUIRED" as const };
    if (now >= endAt) return { ...base, state: "MISSED" as const };
    if (now >= startAt && !checkOutAt) return { ...base, state: "OPEN" as const };
    return { ...base, state: "UPCOMING" as const };
  });
}

export const openWindow = (statuses: readonly WindowStatus[]) => statuses.find((w) => w.state === "OPEN") ?? null;
export const missedCount = (statuses: readonly WindowStatus[]) => statuses.filter((w) => w.state === "MISSED").length;

/** A fallback (file-input) photo is "not live" when the file is older than 5 minutes. */
export function isPhotoStale(lastModifiedMs: number | null, nowMs: number): boolean {
  if (lastModifiedMs === null) return false;
  return nowMs - lastModifiedMs > 5 * 60_000;
}

/** JPEG magic bytes: never trust the client's content-type. */
export function looksLikeJpeg(bytes: Uint8Array): boolean {
  return bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
}

export const MAX_PHOTO_BYTES = 500 * 1024;
export const MAX_THUMB_BYTES = 40 * 1024;
