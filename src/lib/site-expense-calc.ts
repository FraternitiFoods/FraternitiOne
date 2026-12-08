import { PAYER_SITE_SUPERVISOR } from "./site-expense-seed";

/**
 * Pure rules for Site Expense (docs/site-expense/site-expense-handoff.md
 * sections 1, 6, 7, 16). No DB, no server-only: shared by the Server Actions,
 * the pages and the unit tests, so the money / approval rules live in exactly
 * one place.
 */

// ---------------------------------------------------------------- money ----

/** One expense can't be more than ₹10 crore: anything bigger is almost surely a typo. */
export const MAX_EXPENSE_AMOUNT = 100_000_000;

/** Rupees and paise as whole paise, so sums never drift (0.1 + 0.2). */
export function toPaise(rupees: number): number {
  return Math.round(rupees * 100);
}

export function roundMoney(rupees: number): number {
  return toPaise(rupees) / 100;
}

export function sumMoney(values: readonly number[]): number {
  return values.reduce((total, v) => total + toPaise(v), 0) / 100;
}

/** Left to reimburse = Paid - Received (handoff section 1). Can be negative if over-reimbursed. */
export function leftToReimburse(paid: number, received: number): number {
  return (toPaise(paid) - toPaise(received)) / 100;
}

/**
 * Parses what a person types into an amount box: "1,250.50", "₹ 7,55,66,242",
 * "500". Returns null for anything that isn't a plain number with at most two
 * decimals. Does not range-check (see `validateAmountPaid`).
 */
export function parseAmount(input: string): number | null {
  const cleaned = input.replace(/[₹,\s]/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  const value = Number(cleaned);
  return Number.isFinite(value) ? value : null;
}

/** Error message, or null when OK. */
export function validateAmountPaid(amount: number | null): string | null {
  if (amount === null) return "Enter the amount as a number (up to 2 decimals).";
  if (amount <= 0) return "Amount must be more than zero.";
  if (amount > MAX_EXPENSE_AMOUNT) return "Amount looks too large (over ₹10 crore). Please check it.";
  return null;
}

/**
 * The Received rule (handoff sections 1 and 6): anyone other than the Site
 * Supervisor paying means nobody is owed, so Received = Paid. A Site
 * Supervisor payer is owed until Accounts fills Received (0 until then).
 * `currentReceived` is what's stored now, kept for the supervisor case.
 */
export function receivedFor(params: { payer: string; amountPaid: number; currentReceived?: number }): number {
  if (params.payer !== PAYER_SITE_SUPERVISOR) return params.amountPaid;
  return params.currentReceived ?? 0;
}

/** True when Accounts may type a Received amount (only for the Site Supervisor payer). */
export function receivedIsEditable(payer: string): boolean {
  return payer === PAYER_SITE_SUPERVISOR;
}

// ---------------------------------------------------------------- dates ----

export const EARLIEST_EXPENSE_DATE = "2020-01-01";

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Today in India as YYYY-MM-DD, whatever the server's own timezone is. */
export function todayInIst(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(now);
}

/** Valid calendar date in YYYY-MM-DD (rejects 2026-02-31). */
export function isValidIsoDate(value: string): boolean {
  if (!ISO_DATE.test(value)) return false;
  const d = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

/** Handoff section 15: no far-future or typo dates. Expense dates run from 2020-01-01 to today (IST). */
export function validateExpenseDate(value: string, today: string): string | null {
  if (!isValidIsoDate(value)) return "Enter a valid date.";
  if (value > today) return "The expense date can't be in the future.";
  if (value < EARLIEST_EXPENSE_DATE) return "That date is too far in the past.";
  return null;
}

/** Token dates may look a little ahead (planning tomorrow's token): up to 60 days. */
export function validateTokenDate(value: string, today: string): string | null {
  if (!isValidIsoDate(value)) return "Enter a valid token date.";
  if (value < EARLIEST_EXPENSE_DATE) return "That token date is too far in the past.";
  const limit = new Date(`${today}T00:00:00.000Z`);
  limit.setUTCDate(limit.getUTCDate() + 60);
  if (value > limit.toISOString().slice(0, 10)) return "That token date is too far ahead.";
  return null;
}

/** For `@db.Date` columns: midnight UTC of the calendar day. */
export function isoToDbDate(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

export function dbDateToIso(value: Date): string {
  return value.toISOString().slice(0, 10);
}

// ------------------------------------------------------------ approvals ----

/**
 * THE rule for "counts as approved" (handoff section 7): an entry is approved
 * for budgets as soon as ANY ONE approver has ticked. Change the rule here and
 * nowhere else. Every budget / report query that needs it must go through
 * this (or `APPROVED_WHERE` in site-expense-data.ts, which mirrors it).
 */
export function isApproved(ticks: ReadonlyArray<{ approved: boolean }>): boolean {
  return ticks.some((t) => t.approved);
}

export function countTicks(ticks: ReadonlyArray<{ approved: boolean }>): number {
  return ticks.filter((t) => t.approved).length;
}

export type ApprovalStatus = "PENDING" | "PARTLY" | "FULL";

/** Filter / label status: none ticked, some ticked, every active slot ticked. */
export function approvalStatus(tickedCount: number, slotCount: number): ApprovalStatus {
  if (tickedCount <= 0) return "PENDING";
  if (slotCount > 0 && tickedCount >= slotCount) return "FULL";
  return "PARTLY";
}

export type AmountTone = "NORMAL" | "YELLOW" | "GREEN";

/** Amount colour (handoff section 7): no ticks normal, 1 or 2 yellow, all green. */
export function amountTone(tickedCount: number, slotCount: number): AmountTone {
  const status = approvalStatus(tickedCount, slotCount);
  return status === "PENDING" ? "NORMAL" : status === "FULL" ? "GREEN" : "YELLOW";
}

export const APPROVAL_STATUS_LABELS: Record<ApprovalStatus, string> = {
  PENDING: "Pending",
  PARTLY: "Partly approved",
  FULL: "Fully approved",
};

/** A user may tick only a slot linked to them (handoff section 4, test 16). */
export function canTickSlot(params: { slotUserId: string | null; slotActive: boolean; userId: string }): boolean {
  return params.slotActive && params.slotUserId !== null && params.slotUserId === params.userId;
}

// ------------------------------------------------------------- visibility ----

export type ExpenseScope = "ALL" | "OWN" | "NONE";

/** Can this viewer see a given expense? (Supervisors see only entries they created.) */
export function canSeeExpense(scope: ExpenseScope, userId: string, createdByUserId: string | null): boolean {
  if (scope === "ALL") return true;
  if (scope === "OWN") return createdByUserId !== null && createdByUserId === userId;
  return false;
}

/** "Silent for N days": whole days from the last entry to now. Null when a site has no entries. */
export function daysSince(last: Date | null, now: Date = new Date()): number | null {
  if (!last) return null;
  return Math.max(0, Math.floor((now.getTime() - last.getTime()) / 86_400_000));
}
