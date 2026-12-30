import "server-only";

import type { AttLeaveStatus } from "@prisma/client";
import { db } from "@/lib/db";
import { memberWhere } from "./groups";
import { leaveDays, leaveText, yearTotals, type LeaveHalf, type LeaveTotals, type LeaveType } from "./leave";
import { dbDateOf } from "./rules";

/** Company leave, read side (writes: leave-store.ts). */
export type LeaveItem = {
  id: string;
  userId: string;
  name: string;
  /** "Casual leave (first half)" */
  what: string;
  from: string;
  to: string;
  days: number;
  reason: string;
  status: AttLeaveStatus;
  decidedBy: string | null;
  note: string | null;
};

const keyOf = (d: Date) => d.toISOString().slice(0, 10);
type Row = { id: string; userId: string; type: LeaveType; half: LeaveHalf | null; fromDate: Date; toDate: Date; reason: string; status: AttLeaveStatus; decidedBy: string | null; decisionNote: string | null; user: { name: string; isTestSupervisor: boolean } };
const span = (l: Row) => ({ type: l.type, half: l.half, from: keyOf(l.fromDate), to: keyOf(l.toDate) });

function toItem(l: Row, holidays: ReadonlySet<string>): LeaveItem {
  const s = span(l);
  return { id: l.id, userId: l.userId, name: l.user.isTestSupervisor ? `${l.user.name} (test)` : l.user.name, what: leaveText(s), from: s.from, to: s.to, days: leaveDays(s, holidays), reason: l.reason, status: l.status, decidedBy: l.decidedBy, note: l.decisionNote };
}

const include = { user: { select: { name: true, isTestSupervisor: true } } } as const;
/** Everything of this year, plus requests that still wait. */
const thisYear = (year: string) => ({ OR: [{ status: "PENDING" as const }, { toDate: { gte: dbDateOf(`${year}-01-01`) } }] });
const loadHolidays = async () => new Set((await db.attHoliday.findMany({ where: { group: "COMPANY" }, select: { date: true } })).map((h) => keyOf(h.date)));

export type LeaveBoard = { pending: LeaveItem[]; decided: LeaveItem[]; used: { userId: string; name: string; totals: LeaveTotals }[]; people: { id: string; name: string }[] };

/** The Leave tab: waiting requests (oldest date first), everything decided this year (newest date first), and leave used this year per person. */
export async function getLeaveBoard(todayKey: string, includeTest = false): Promise<LeaveBoard> {
  const year = todayKey.slice(0, 4);
  const [leaves, people, holidays] = await Promise.all([
    db.attLeave.findMany({ where: { ...thisYear(year), ...(includeTest ? {} : { user: { isTestSupervisor: false } }) }, include, orderBy: { fromDate: "asc" } }),
    db.user.findMany({ where: { ...memberWhere("COMPANY", includeTest), isActive: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    loadHolidays(),
  ]);
  const approved = new Map<string, Row[]>();
  for (const l of leaves) if (l.status === "APPROVED") approved.set(l.userId, [...(approved.get(l.userId) ?? []), l]);
  return {
    pending: leaves.filter((l) => l.status === "PENDING").map((l) => toItem(l, holidays)),
    decided: leaves.filter((l) => l.status === "APPROVED" || l.status === "REJECTED").reverse().map((l) => toItem(l, holidays)),
    used: people.map((p) => ({ userId: p.id, name: p.name, totals: yearTotals((approved.get(p.id) ?? []).map(span), year, holidays) })),
    people,
  };
}

/** An employee's own leaves: newest first, with what they used this year. */
export async function getMyLeaves(userId: string, todayKey: string): Promise<{ items: LeaveItem[]; totals: LeaveTotals }> {
  const year = todayKey.slice(0, 4);
  const [leaves, holidays] = await Promise.all([db.attLeave.findMany({ where: { userId, ...thisYear(year) }, include, orderBy: { fromDate: "desc" } }), loadHolidays()]);
  return { items: leaves.map((l) => toItem(l, holidays)), totals: yearTotals(leaves.filter((l) => l.status === "APPROVED").map(span), year, holidays) };
}

export const countPendingLeave = (): Promise<number> => db.attLeave.count({ where: { status: "PENDING", user: { isTestSupervisor: false } } });
