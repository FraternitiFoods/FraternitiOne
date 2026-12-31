import { breakupLines, type Breakup } from "./breakup";
import { clock12, formatHours } from "./format";
import { EVENT_FLAGS, istClock, missedCount, type WindowStatus } from "./rules";

/** Derived values for the Admin pages (docs/attendance-plan.md sections 9, 10). Pure: no DB. */

export type DayEventLite = { type: "CHECK_IN" | "PRESENCE" | "CHECK_OUT"; flags: string[]; windowIndex: number | null; serverTime: Date };

/** All flags of a day: every event's flags + the ones that only exist on read (no checkout, missed presence). */
export function dayFlags(params: { status: string; events: readonly DayEventLite[]; statuses: readonly WindowStatus[] }): string[] {
  const out = new Set<string>();
  for (const e of params.events) for (const f of e.flags) out.add(f);
  if (params.status === "NO_CHECKOUT") out.add(EVENT_FLAGS.NO_CHECKOUT);
  if (missedCount(params.statuses) > 0) out.add(EVENT_FLAGS.MISSED_PRESENCE);
  return [...out];
}

/** "CI 09:41 ✓  PC1 ✓  PC2 ✗  CO 18:05" style pieces for one day. */
export function dayStrip(params: { checkInAt: Date | null; checkOutAt: Date | null; statuses: readonly WindowStatus[] }): { label: string; state: "ok" | "bad" | "idle" }[] {
  const out: { label: string; state: "ok" | "bad" | "idle" }[] = [];
  out.push(params.checkInAt ? { label: `CI ${istClock(params.checkInAt)}`, state: "ok" } : { label: "CI –", state: "idle" });
  for (const w of params.statuses) {
    if (w.state === "NOT_REQUIRED") continue;
    out.push({ label: `PC${w.index + 1} ${w.state === "DONE" ? "✓" : w.state === "MISSED" ? "✗" : "…"}`, state: w.state === "DONE" ? "ok" : w.state === "MISSED" ? "bad" : "idle" });
  }
  out.push(params.checkOutAt ? { label: `CO ${istClock(params.checkOutAt)}`, state: "ok" } : { label: "CO –", state: "idle" });
  return out;
}

export type MonthCode = "P" | "L" | "H" | "S" | "A" | "N" | "R" | "…" | "–" | "";

export const MONTH_LEGEND: Record<Exclude<MonthCode, "">, string> = {
  P: "Present (full day)",
  L: "Present, came late",
  H: "Half day",
  S: "Short (under half day)",
  A: "Absent",
  N: "No check out (needs review)",
  R: "Rejected by Admin",
  "…": "Day in progress",
  "–": "Sunday / holiday, no work",
};

/** One cell of the month grid. `off` = Sunday or holiday. */
export function monthCell(params: {
  day: { status: string; dayType: string | null; late: boolean; reviewStatus: string } | null;
  dateKey: string;
  todayKey: string;
  off: boolean;
  /** IST date the supervisor's account was created. Days before it are not theirs: blank, never "Absent". */
  joinedKey?: string;
  /** IST date the person was switched off (company only). Later days are blank too. */
  leftKey?: string;
}): MonthCode {
  const { day, dateKey, todayKey, off, joinedKey, leftKey } = params;
  if (day) {
    if (day.reviewStatus === "REJECTED") return "R";
    if (day.status === "NO_CHECKOUT") return "N";
    if (day.status === "OPEN") return "…";
    switch (day.dayType) {
      case "FULL": return day.late ? "L" : "P";
      case "HALF": return "H";
      case "SHORT": return "S";
      default: return "A";
    }
  }
  if (dateKey > todayKey) return "";
  if (joinedKey && dateKey < joinedKey) return "";
  if (leftKey && dateKey >= leftKey) return "";
  if (off) return "–";
  return dateKey === todayKey ? "" : "A";
}

/** Hover text of one month cell: hours on the first line, in/out on the second, then the time per place. "" when there was no check in. */
export function monthTip(day: { status: string; checkInAt: Date | null; checkOutAt: Date | null; hoursWorked: number | null } | null, stillIn = "Still on site", breakup: Breakup | null = null): string {
  if (!day?.checkInAt) return "";
  const first = day.checkOutAt && day.hoursWorked !== null ? formatHours(day.hoursWorked) : day.status === "OPEN" ? stillIn : "No check out";
  return [first, `In ${clock12(day.checkInAt)}${day.checkOutAt ? `, Out ${clock12(day.checkOutAt)}` : ""}`, ...breakupLines(breakup)].join("\n");
}

const VALUE: Partial<Record<MonthCode, number>> = { P: 1, L: 1, H: 0.5 };

export function monthTotals(codes: readonly MonthCode[]): { presentDays: number; late: number; absent: number; toReview: number } {
  let presentDays = 0, late = 0, absent = 0, toReview = 0;
  for (const c of codes) {
    presentDays += VALUE[c] ?? 0;
    if (c === "L") late++;
    if (c === "A" || c === "R") absent++;
    if (c === "N") toReview++;
  }
  return { presentDays, late, absent, toReview };
}

/** "2026-12" -> every date key of the month. */
export function monthDateKeys(month: string): string[] {
  const [y, m] = month.split("-").map(Number);
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return Array.from({ length: days }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`);
}

export const isMonthKey = (v: unknown): v is string => typeof v === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(v);

/** IST "HH:MM" on a date key -> the instant (for manual entry). */
export function parseClock(hhmm: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(hhmm);
}
