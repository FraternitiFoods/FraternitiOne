import { wording, type AttGroup } from "./groups";
import { EVENT_FLAGS, istMinutes } from "./rules";

/** Plain wording shared by the emails, the Google Sheet and the Month page. Pure and client-safe. */

/** 6.25 -> "6h 15 mins"; under an hour -> "19 mins". */
export function formatHours(hours: number): string {
  const total = Math.max(0, Math.round(hours * 60));
  const h = Math.floor(total / 60);
  const mins = `${total % 60} ${total % 60 === 1 ? "min" : "mins"}`;
  return h === 0 ? mins : `${h}h ${mins}`;
}

/** "4:15 PM" in IST. */
export function clock12(at: Date): string {
  const m = istMinutes(at);
  const h = Math.floor(m / 60);
  return `${h % 12 || 12}:${String(m % 60).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}

/** 22 -> "10 PM". */
export function hourLabel(hour: number): string {
  return `${hour % 12 || 12} ${hour < 12 ? "AM" : "PM"}`;
}

/** "2026-12-16" -> "16 Dec 2026". */
export function niceDate(key: string): string {
  return new Date(`${key}T00:00:00.000Z`).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
}

/** "2026-12" -> "December 2026". */
export function niceMonth(month: string): string {
  return new Date(`${month}-01T00:00:00.000Z`).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
}

export const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const TD = "padding:6px 10px;border:1px solid #ddd;text-align:left;vertical-align:top;";

/** Email-safe table (inline styles only). Every cell is escaped here. */
export function htmlTable(headers: readonly string[], rows: readonly (readonly string[])[]): string {
  const head = headers.map((h) => `<th style="${TD}background:#f3f4f6;">${escapeHtml(h)}</th>`).join("");
  const body = rows.map((r) => `<tr>${r.map((c) => `<td style="${TD}">${escapeHtml(c)}</td>`).join("")}</tr>`).join("");
  return `<table style="border-collapse:collapse;font-size:14px;"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`;
}

export type DayTextInput = {
  status: "OPEN" | "COMPLETE" | "NO_CHECKOUT" | "MANUAL";
  reviewStatus: "PENDING" | "OK" | "REJECTED";
  dayType: "FULL" | "HALF" | "SHORT" | "ABSENT" | null;
  late: boolean;
  flags: readonly string[];
};

/** One plain word or two for a day that has a check in. */
export function dayStatus(d: DayTextInput, group: AttGroup = "SITE"): string {
  if (d.reviewStatus === "REJECTED") return "Rejected";
  if (d.status === "NO_CHECKOUT") return "No check out";
  if (d.status === "OPEN") return wording(group, "On site");
  return d.reviewStatus === "PENDING" ? "Needs checking" : "Done";
}

const FLAG_TEXT: Record<string, string> = {
  [EVENT_FLAGS.OUTSIDE]: "was away from the site",
  [EVENT_FLAGS.WEAK_GPS]: "phone location was weak",
  [EVENT_FLAGS.NO_SITE_GEO]: "site location is not set in the app",
  [EVENT_FLAGS.NO_LOCATION]: "location was not available",
  [EVENT_FLAGS.TELEPORT]: "location jumped too fast",
  [EVENT_FLAGS.DIFFERENT_PHONE]: "used a different phone",
  [EVENT_FLAGS.OTHER_USER_PHONE]: "used another person's phone",
  [EVENT_FLAGS.PHOTO_NOT_LIVE]: "photo was not taken live",
  [EVENT_FLAGS.CHECKOUT_OTHER_SITE]: "checked out at another site",
  [EVENT_FLAGS.LATE_CHECKOUT]: "checked out very late",
  [EVENT_FLAGS.HOLIDAY_WORK]: "worked on Sunday/holiday",
  [EVENT_FLAGS.MISSED_PRESENCE]: "missed a presence check",
  [EVENT_FLAGS.FAKE_GPS]: "fake location app detected",
  [EVENT_FLAGS.TRACKING_GAP]: "phone stopped sending location",
};

/** Everything worth knowing about a day in simple English: "Late, half day, was away from the site". */
export function dayNotes(d: DayTextInput, group: AttGroup = "SITE"): string {
  const notes: string[] = [];
  if (d.late) notes.push("late");
  if (d.dayType === "HALF") notes.push("half day");
  if (d.dayType === "SHORT") notes.push("short day");
  // "No checkout" is already the status, so it is not repeated here.
  for (const f of d.flags) if (f !== EVENT_FLAGS.NO_CHECKOUT) notes.push(wording(group, FLAG_TEXT[f] ?? f.toLowerCase()));
  const text = notes.join(", ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}
