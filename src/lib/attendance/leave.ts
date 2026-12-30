import type { MonthCode } from "./admin-rules";
import { dbDateOf, isSunday, isValidDateKey } from "./rules";

/** Company leave rules. Pure and client-safe: no DB. Dates are inclusive IST date keys ("2026-12-31"). */

export const LEAVE_TYPES = ["CASUAL", "SICK", "UNPAID", "WFH"] as const;
export type LeaveType = (typeof LEAVE_TYPES)[number];
export type LeaveHalf = "FIRST" | "SECOND";
export const LEAVE_LABEL: Record<LeaveType, string> = { CASUAL: "Casual leave", SICK: "Sick leave", UNPAID: "Unpaid leave", WFH: "Work from home" };
export const HALF_LABEL: Record<LeaveHalf, string> = { FIRST: "first half", SECOND: "second half" };

export const MAX_LEAVE_DAYS = 31;
export const MAX_BACKDATE_DAYS = 7;
export const MAX_AHEAD_DAYS = 180;

const CODE = { CASUAL: "CL", SICK: "SL", UNPAID: "UL", WFH: "WFH" } as const;
type FullCode = (typeof CODE)[LeaveType];
export type LeaveCode = FullCode | `½${FullCode}`;
export type GridCode = MonthCode | LeaveCode;

export const LEAVE_LEGEND: Record<string, string> = { CL: "Casual leave", SL: "Sick leave", UL: "Unpaid leave", WFH: "Work from home", "½": "Half-day leave and no check in" };

/** What one approved leave means for one day. */
export type LeaveDay = { type: LeaveType; half: LeaveHalf | null };

export const leaveCode = (l: LeaveDay): LeaveCode => (l.half ? `½${CODE[l.type]}` : CODE[l.type]);
export const leaveText = (l: LeaveDay): string => LEAVE_LABEL[l.type] + (l.half ? ` (${HALF_LABEL[l.half]})` : "");

export const addDays = (key: string, days: number): string => new Date(dbDateOf(key).getTime() + days * 86_400_000).toISOString().slice(0, 10);

/** Every date from `from` to `to`, both included. */
export function datesBetween(from: string, to: string): string[] {
  const out: string[] = [];
  for (let k = from; k <= to && out.length < 400; k = addDays(k, 1)) out.push(k);
  return out;
}

/** Working days a leave uses: Sundays and holidays inside it are free; half = 0.5. */
export function leaveDays(l: { from: string; to: string; half: LeaveHalf | null }, holidays: ReadonlySet<string>): number {
  const days = datesBetween(l.from, l.to).filter((k) => !isSunday(k) && !holidays.has(k)).length;
  return l.half ? days / 2 : days;
}

export type LeaveInput = { type: LeaveType; from: string; to: string; half: LeaveHalf | null; reason: string };

/** `byAdmin`: an Admin may also enter an older leave (someone told them on the phone). */
export function parseLeaveInput(raw: unknown, todayKey: string, byAdmin = false): { ok: true; data: LeaveInput } | { ok: false; error: string } {
  const bad = (error: string) => ({ ok: false as const, error });
  if (!raw || typeof raw !== "object") return bad("Invalid input.");
  const r = raw as Record<string, unknown>;
  const type = LEAVE_TYPES.find((t) => t === r.type);
  if (!type) return bad("Pick a leave type.");
  const half = r.half === "FIRST" || r.half === "SECOND" ? r.half : null;
  if (!isValidDateKey(r.from)) return bad("Pick the date.");
  const to = half ? r.from : r.to;
  if (!isValidDateKey(to)) return bad("Pick the last date.");
  if (to < r.from) return bad("The last date must be on or after the first date.");
  if (datesBetween(r.from, to).length > MAX_LEAVE_DAYS) return bad(`One leave can be up to ${MAX_LEAVE_DAYS} days. Add a second one for the rest.`);
  if (!byAdmin && r.from < addDays(todayKey, -MAX_BACKDATE_DAYS)) return bad(`You can apply for up to ${MAX_BACKDATE_DAYS} days back. For older dates ask Admin.`);
  if (to > addDays(todayKey, MAX_AHEAD_DAYS)) return bad("This date is too far ahead.");
  const reason = typeof r.reason === "string" ? r.reason.trim() : "";
  if (reason.length < 3) return bad("Write a short reason (at least 3 characters).");
  return { ok: true, data: { type, from: r.from, to, half, reason: reason.slice(0, 300) } };
}

/** Two leaves clash when they share a date, except the first and second half of the same day. */
export function leavesClash(a: { from: string; to: string; half: LeaveHalf | null }, b: { from: string; to: string; half: LeaveHalf | null }): boolean {
  if (a.to < b.from || b.to < a.from) return false;
  return !(a.half && b.half && a.half !== b.half);
}

type LeaveRow = { userId: string; type: LeaveType; half: LeaveHalf | null; fromDate: Date; toDate: Date };

/** userId -> date key -> leave, for approved leaves, only inside [from, to]. Two different halves of one day count as a full day of the first one. */
export function leaveByDay(leaves: readonly LeaveRow[], from: string, to: string): Map<string, Map<string, LeaveDay>> {
  const out = new Map<string, Map<string, LeaveDay>>();
  for (const l of leaves) {
    const mine = out.get(l.userId) ?? new Map<string, LeaveDay>();
    out.set(l.userId, mine);
    const start = l.fromDate.toISOString().slice(0, 10);
    const end = l.toDate.toISOString().slice(0, 10);
    for (const k of datesBetween(start < from ? from : start, end > to ? to : end)) {
      const other = mine.get(k);
      mine.set(k, other ? { type: other.type, half: null } : { type: l.type, half: l.half });
    }
  }
  return out;
}

export type LeaveTotals = Record<LeaveType, number>;

/**
 * Puts leave on top of a normal month row. The attendance record always wins: a leave is only used up when the person did not
 * work it (a half leave is used unless they still worked a full day). `codes` are the plain codes from monthCell.
 */
export function applyLeave(params: { codes: readonly MonthCode[]; dateKeys: readonly string[]; todayKey: string; off: ReadonlySet<string>; leaves: ReadonlyMap<string, LeaveDay> | undefined }): {
  codes: GridCode[];
  used: LeaveTotals;
  /** Absent days that a leave explains (1, or 0.5 when the other half was not worked either). */
  excusedAbsent: number;
} {
  const used: LeaveTotals = { CASUAL: 0, SICK: 0, UNPAID: 0, WFH: 0 };
  let excusedAbsent = 0;
  const codes = params.dateKeys.map((k, i): GridCode => {
    const code = params.codes[i];
    const leave = params.leaves?.get(k);
    if (!leave || isSunday(k) || params.off.has(k)) return code;
    const worked = !(code === "A" || code === "");
    if (worked) {
      if (leave.half && (code === "H" || code === "S")) used[leave.type] += 0.5;
      return code;
    }
    const days = leave.half ? 0.5 : 1;
    used[leave.type] += days;
    if (code === "A") excusedAbsent += days;
    return leaveCode(leave);
  });
  return { codes, used, excusedAbsent };
}

/** Approved days per type inside one calendar year (Sundays and holidays not counted). Only a count: there is no yearly limit. */
export function yearTotals(leaves: readonly { type: LeaveType; half: LeaveHalf | null; from: string; to: string }[], year: string, holidays: ReadonlySet<string>): LeaveTotals {
  const totals: LeaveTotals = { CASUAL: 0, SICK: 0, UNPAID: 0, WFH: 0 };
  for (const l of leaves) {
    const from = l.from < `${year}-01-01` ? `${year}-01-01` : l.from;
    const to = l.to > `${year}-12-31` ? `${year}-12-31` : l.to;
    if (from <= to) totals[l.type] += leaveDays({ from, to, half: l.half }, holidays);
  }
  return totals;
}
