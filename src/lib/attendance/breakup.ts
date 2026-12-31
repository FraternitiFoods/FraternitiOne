import { formatHours } from "./format";
import { placeOf, type Place } from "./places";
import { haversineM, type LatLng } from "./rules";
import { isUsableFix } from "./tracking";

/** Where the hours of one day were spent. Pure: no DB, unit-tested. Saved as AttDay.locationBreakup; it never changes the day's hours or P / H / S. */
export type Breakup = {
  /** The site / office of the check in. */
  own: { name: string; min: number };
  /** Other saved places, longest first. */
  others: { name: string; min: number }[];
  /** Not inside any saved place. */
  away: number;
  /** The phone sent no usable location for longer than the gap limit. */
  noSignal: number;
};

/** Away for less than this, with the same place before and after, is a GPS jump and counts as that place. */
export const SHORT_AWAY_MINUTES = 10;

const AWAY = "away";
const NO_SIGNAL = "no-signal";
const MIN = 60_000;

export type BreakupPoint = LatLng & { at: Date; accuracyM: number | null };
export type BreakupInput = {
  own: Place;
  places: readonly Place[];
  points: readonly BreakupPoint[];
  from: Date;
  /** Null = never checked out: counted up to the last point. */
  to: Date | null;
  gapMinutes: number;
  /** The day's own hours; the parts always add up to them. */
  hoursWorked: number | null;
};

/** The time between two points belongs to the place of the first one, or to "no signal" when the points are too far apart. Null = nothing to say. */
export function computeBreakup(i: BreakupInput): Breakup | null {
  const known = i.places.some((p) => p.key === i.own.key) ? i.places : [...i.places, i.own];
  // Same allowance for GPS error at the own site as trackingStatus, so this and the Live Map agree.
  const keyAt = (p: BreakupPoint) => placeOf(p, i.own.key, known)?.key ?? (haversineM(i.own, p) - Math.max(0, p.accuracyM ?? 0) <= i.own.radiusM ? i.own.key : AWAY);
  const points = i.points
    .filter((p) => isUsableFix(p.accuracyM) && p.at >= i.from && (!i.to || p.at <= i.to))
    .sort((a, b) => a.at.getTime() - b.at.getTime());
  const end = i.to ?? points.at(-1)?.at;
  if (!end || end <= i.from) return null;

  const parts: { key: string; ms: number }[] = [];
  const add = (key: string, ms: number) => {
    const last = parts.at(-1);
    if (last?.key === key) last.ms += ms;
    else if (ms > 0) parts.push({ key, ms });
  };
  let at = i.from;
  let key = points.length ? keyAt(points[0]) : NO_SIGNAL;
  for (const p of [...points, null]) {
    const ms = (p?.at ?? end).getTime() - at.getTime();
    add(ms > i.gapMinutes * MIN ? NO_SIGNAL : key, ms);
    if (p) [at, key] = [p.at, keyAt(p)];
  }

  const sum = new Map<string, number>();
  parts.forEach((part, n) => {
    const around = parts[n - 1]?.key;
    const jump = part.key === AWAY && part.ms < SHORT_AWAY_MINUTES * MIN && around === parts[n + 1]?.key && around !== undefined && around !== NO_SIGNAL;
    const to = jump ? around : part.key;
    sum.set(to, (sum.get(to) ?? 0) + part.ms);
  });

  const minutes = new Map([...sum].map(([k, ms]) => [k, Math.round(ms / MIN)]));
  const total = i.hoursWorked !== null ? Math.round(i.hoursWorked * 60) : Math.round((end.getTime() - i.from.getTime()) / MIN);
  if (total <= 0) return null;
  // Rounding leftovers go to the longest part, so the list always adds up to the hours shown next to it.
  const longest = [...minutes].sort((a, b) => b[1] - a[1])[0][0];
  minutes.set(longest, minutes.get(longest)! + total - [...minutes.values()].reduce((a, b) => a + b, 0));

  return {
    own: { name: i.own.name, min: minutes.get(i.own.key) ?? 0 },
    others: known
      .filter((p) => p.key !== i.own.key && (minutes.get(p.key) ?? 0) > 0)
      .map((p) => ({ name: p.name, min: minutes.get(p.key)! }))
      .sort((a, b) => b.min - a.min),
    away: minutes.get(AWAY) ?? 0,
    noSignal: minutes.get(NO_SIGNAL) ?? 0,
  };
}

/** Saved JSON -> breakup. The nightly job saves `false` for a day it can say nothing about (no points, no site location). */
export const readBreakup = (json: unknown): Breakup | null => (json && typeof json === "object" ? (json as Breakup) : null);

/** ["Site A: 5h 10 mins", "Away: 40 mins"]: only the parts that are not zero. */
export function breakupLines(b: Breakup | null | undefined): string[] {
  if (!b) return [];
  return [b.own, ...b.others, { name: "Away", min: b.away }, { name: "No signal", min: b.noSignal }].filter((p) => p.min > 0).map((p) => `${p.name}: ${formatHours(p.min / 60)}`);
}

export const breakupText = (b: Breakup | null | undefined): string => breakupLines(b).join(", ");

/** Column names for `breakupParts`; pass them through `wording` for the company side. */
export const BREAKUP_HEADERS = ["At site", "Other places", "Away", "No signal"] as const;

/** Minutes in the order of BREAKUP_HEADERS, added up over any number of days. */
export function breakupParts(days: readonly (Breakup | null | undefined)[]): number[] {
  const out = [0, 0, 0, 0];
  for (const b of days) {
    if (!b) continue;
    [b.own.min, b.others.reduce((a, o) => a + o.min, 0), b.away, b.noSignal].forEach((min, n) => (out[n] += min));
  }
  return out;
}

/** 310 -> 5.17, for CSV files. */
export const decimalHours = (min: number): number => Math.round((min / 60) * 100) / 100;

/** 310 -> "05:10": text that still sorts correctly in the Google Sheet. */
export const hhmm = (min: number): string => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
