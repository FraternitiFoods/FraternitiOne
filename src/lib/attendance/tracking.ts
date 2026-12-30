import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";

/**
 * Pure rules for live location tracking (Check In to Check Out). No DB, no server-only: unit-tested.
 * The phone's clock is never trusted: every time it sends is clamped against the server clock and the check-in time.
 */

export const MAX_PINGS_PER_REQUEST = 100;
export const TRACKING_STATUSES = ["ON_SITE", "AT_PLACE", "AWAY", "SIGNAL_LOST", "NO_DATA"] as const;
export type TrackingStatus = (typeof TRACKING_STATUSES)[number];

/** The raw token goes to the phone once; only its sha256 is stored, so a database leak does not give anyone a working token. */
export function newTrackingToken(): { token: string; hash: string } {
  const token = randomBytes(32).toString("base64url");
  return { token, hash: hashTrackingToken(token) };
}

export function hashTrackingToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

const PointSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  acc: z.number().min(0).max(100_000).nullish(),
  /** Phone time in epoch milliseconds. */
  t: z.number().int().positive(),
  sim: z.boolean().optional(),
  kind: z.enum(["move", "heartbeat"]).optional(),
});
/** What the phone says about itself: lets the Admin see why a tracked supervisor shows no points. Sent with points, or alone when there is no fix. */
const DiagSchema = z.object({
  /** Phone time of its last GPS fix (epoch ms), 0 / missing = it never had one. */
  fixAt: z.number().int().min(0).nullish(),
  err: z.string().max(500).nullish(),
  v: z.string().max(40).nullish(),
});
const BodySchema = z
  .object({ points: z.array(PointSchema).max(MAX_PINGS_PER_REQUEST), diag: DiagSchema.nullish() })
  // An empty batch is only valid as a "diag-only" report (a body with neither is junk).
  .refine((b) => b.points.length > 0 || !!b.diag);

export type PingPoint = { lat: number; lng: number; accuracyM: number | null; t: number; simulated: boolean; kind: string | null };
export type PingDiag = { fixAtMs: number | null; error: string | null; appVersion: string | null };

/** Free text from a phone is shown to Admins: control characters out, short. */
function cleanText(v: string | null | undefined, max: number): string | null {
  const t = Array.from(v ?? "")
    .map((ch) => (ch.charCodeAt(0) < 32 || ch.charCodeAt(0) === 127 ? " " : ch))
    .join("")
    .trim()
    .slice(0, max);
  return t === "" ? null : t;
}

export function parsePingBody(raw: unknown): { ok: true; points: PingPoint[]; diag: PingDiag | null } | { ok: false } {
  const parsed = BodySchema.safeParse(raw);
  if (!parsed.success) return { ok: false };
  const points = parsed.data.points
    .filter((p) => !(p.lat === 0 && p.lng === 0)) // "no fix" value
    .map((p) => ({ lat: p.lat, lng: p.lng, accuracyM: p.acc ?? null, t: p.t, simulated: p.sim === true, kind: p.kind ?? null }));
  const d = parsed.data.diag;
  const diag: PingDiag | null = d ? { fixAtMs: d.fixAt ? d.fixAt : null, error: cleanText(d.err, 200), appVersion: cleanText(d.v, 40) } : null;
  return { ok: true, points, diag };
}

/**
 * Server-side time of a point: never in the future (clamped to now), and null (drop it) when it is from before the check in,
 * which can only be a stale phone clock or a leftover from an earlier day.
 */
export function clampRecordedAt(phoneMs: number, nowMs: number, checkInMs: number): Date | null {
  const at = Math.min(phoneMs, nowMs);
  return at < checkInMs ? null : new Date(at);
}

/** A fix this inaccurate (metres, usually a network guess) is stored but never used as the supervisor's position. */
export const MAX_STATUS_ACCURACY_M = 150;
/** A supervisor who never checked out stops being tracked this long after Check In. */
export const MAX_TRACKING_HOURS = 14;

/** Unknown accuracy counts as usable (older phones / apps may not send it). */
export function isUsableFix(accuracyM: number | null | undefined): boolean {
  return accuracyM == null || accuracyM <= MAX_STATUS_ACCURACY_M;
}

export function trackingExpired(checkInAt: Date, now: Date, maxHours: number = MAX_TRACKING_HOURS): boolean {
  return now.getTime() - checkInAt.getTime() > maxHours * 3_600_000;
}

export type TrackingInput = {
  /** Distance of the last point from the site centre, null if unknown. */
  distanceM: number | null;
  /** Accuracy of that point in metres, null if unknown (treated as exact). */
  accuracyM?: number | null;
  radiusM: number | null;
  lastPingAt: Date | null;
  /** When the day was checked in; used when no point has arrived yet. */
  checkInAt: Date | null;
  now: Date;
  gapMinutes: number;
};

/**
 * Where a checked-in supervisor stands right now. SIGNAL_LOST wins over distance: an old point says nothing about now.
 * AWAY needs the point to be outside the radius even after allowing for its GPS error; if it could still be inside,
 * the supervisor gets the benefit of the doubt (a false "away" accuses someone, a missed one is caught by the next point).
 */
export function trackingStatus(i: TrackingInput): TrackingStatus {
  const since = i.lastPingAt ?? i.checkInAt;
  if (since && i.now.getTime() - since.getTime() > i.gapMinutes * 60_000) return "SIGNAL_LOST";
  if (!i.lastPingAt) return "NO_DATA";
  if (i.distanceM === null || i.radiusM === null) return "NO_DATA";
  return i.distanceM - Math.max(0, i.accuracyM ?? 0) > i.radiusM ? "AWAY" : "ON_SITE";
}

/** "now", "5 min ago", "2 h ago": for the Admin screens. */
export function ago(at: Date | null, now: Date): string {
  if (!at) return "never";
  const min = Math.max(0, Math.round((now.getTime() - at.getTime()) / 60_000));
  if (min < 1) return "just now";
  if (min < 60) return `${min} min ago`;
  const h = Math.floor(min / 60);
  return `${h} h ${min % 60} min ago`;
}

/** One line for the Admin about what the phone reported: "Phone reported 2 min ago · GPS fix 9 min ago · app 1.1". Null when it never reported. */
export function trackerNote(i: { diagAt: Date | null; fixAt: Date | null; diag: string | null; appVersion: string | null; now: Date }): string | null {
  if (!i.diagAt && !i.fixAt) return null;
  const parts: string[] = [];
  if (i.diagAt) parts.push(`Phone reported ${ago(i.diagAt, i.now)}`);
  parts.push(i.fixAt ? `GPS fix ${ago(i.fixAt, i.now)}` : "no GPS fix yet");
  if (i.diag) parts.push(`error: ${i.diag}`);
  if (i.appVersion) parts.push(`app ${i.appVersion}`);
  return parts.join(" · ");
}

/**
 * A gap alert is due when the open, tracked day has been silent for more than `gapMinutes`, and the Admin was not already
 * told about this same silence (an alert is only repeated after a point arrived in between).
 */
export function gapAlertDue(day: { lastPingAt: Date | null; checkInAt: Date | null; gapAlertedAt: Date | null }, now: Date, gapMinutes: number): boolean {
  const since = day.lastPingAt ?? day.checkInAt;
  if (!since) return false;
  if (now.getTime() - since.getTime() <= gapMinutes * 60_000) return false;
  if (!day.gapAlertedAt) return true;
  return !!day.lastPingAt && day.gapAlertedAt.getTime() < day.lastPingAt.getTime();
}
