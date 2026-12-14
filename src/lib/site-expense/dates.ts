/**
 * Every "today", date and token day in Site Expense is an India (Asia/Kolkata,
 * UTC+05:30, no DST) calendar day. A day is carried as a "yyyy-mm-dd" key and
 * stored in Postgres @db.Date columns as that day at 00:00 UTC.
 */

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

/** The India calendar day of an instant, as "yyyy-mm-dd". */
export function istDateKey(instant: Date): string {
  return new Date(instant.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
}

export function todayKey(now: Date = new Date()): string {
  return istDateKey(now);
}

export function isValidDateKey(key: unknown): key is string {
  if (typeof key !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(key)) return false;
  const d = new Date(`${key}T00:00:00.000Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === key;
}

/** "yyyy-mm-dd" -> the Date to store in a @db.Date column. */
export function dateFromKey(key: string): Date {
  if (!isValidDateKey(key)) throw new Error(`Invalid date: ${key}`);
  return new Date(`${key}T00:00:00.000Z`);
}

/** A @db.Date value read back from Postgres -> "yyyy-mm-dd". */
export function keyFromDbDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function addDaysKey(key: string, days: number): string {
  const d = dateFromKey(key);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Whole days from `fromKey` to `toKey` (positive when toKey is later). */
export function diffDays(fromKey: string, toKey: string): number {
  return Math.round((dateFromKey(toKey).getTime() - dateFromKey(fromKey).getTime()) / 86_400_000);
}

/** "2026-12-05" -> "05 Dec 2026". */
export function formatDateKey(key: string): string {
  const d = dateFromKey(key);
  return d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
}

/** First day of the month of `key`. */
export function monthStartKey(key: string): string {
  return `${key.slice(0, 7)}-01`;
}

/**
 * The date of a new entry: the date the person chose, else the day it was
 * submitted (India time). Garbage in the chosen date falls back to the submit day.
 */
export function entryDateKey(chosen: unknown, submittedAt: Date): string {
  if (typeof chosen === "string") {
    const m = /^(\d{4}-\d{2}-\d{2})/.exec(chosen.trim());
    if (m && isValidDateKey(m[1])) return m[1];
  }
  return istDateKey(submittedAt);
}
