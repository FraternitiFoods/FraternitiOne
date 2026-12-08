import { OTHER_GROUP_NAME } from "./site-expense-seed";
import { leftToReimburse, parseAmount, roundMoney, sumMoney, toPaise } from "./site-expense-calc";

/**
 * Pure site-budget math (handoff section 8): Expected vs Actual per category,
 * where Actual counts APPROVED expenses only (the one rule is `isApproved` /
 * `APPROVED_WHERE`; callers pass in already-approved sums). No DB, no
 * server-only, so it is unit-tested.
 */

export type BudgetCategory = { id: string; mainGroup: string; name: string; isActive: boolean };

/** Approved spend, already attributed to its final category id (null = no category at all). */
export type BudgetActual = { categoryId: string | null; amount: number; count: number };

export type BudgetRow = {
  /** Null only for the synthetic "Uncategorized" row (approved spend with no category). */
  categoryId: string | null;
  name: string;
  expected: number;
  actual: number;
  /** Expected - Actual: negative means over budget. */
  variance: number;
  count: number;
  note: string;
};

export type BudgetGroup = {
  mainGroup: string;
  rows: BudgetRow[];
  expected: number;
  actual: number;
  variance: number;
  count: number;
};

export type BudgetTotals = { expected: number; actual: number; variance: number; count: number };

/** The category an approved entry counts under: Accounts' final pick, else the form's, else the catch-all. */
export function effectiveCategoryId(
  e: { budgetCategoryId: string | null; categoryId: string | null },
  fallbackCategoryId: string | null
): string | null {
  return e.budgetCategoryId ?? e.categoryId ?? fallbackCategoryId;
}

export function budgetNote(count: number): string {
  if (count <= 0) return "";
  return `${count} ${count === 1 ? "entry" : "entries"} approved`;
}

/** Expected - Actual, in whole paise. */
export function varianceOf(expected: number, actual: number): number {
  return leftToReimburse(expected, actual);
}

/**
 * Builds the grouped grid. A category shows when it is active, or still has an
 * Expected amount or approved spend (so switching a category off never hides
 * money). Approved spend whose category is missing or unknown lands in an
 * "Uncategorized" row, so the grand total always equals the sum of approved
 * entries.
 */
export function buildBudget(params: {
  /** In display order (sortOrder). */
  categories: BudgetCategory[];
  expected: ReadonlyMap<string, number>;
  actuals: readonly BudgetActual[];
}): { groups: BudgetGroup[]; totals: BudgetTotals } {
  const known = new Set(params.categories.map((c) => c.id));
  const actualBy = new Map<string, { amount: number[]; count: number }>();
  const stray = { amount: [] as number[], count: 0 };
  for (const a of params.actuals) {
    if (a.categoryId && known.has(a.categoryId)) {
      const slot = actualBy.get(a.categoryId) ?? { amount: [], count: 0 };
      slot.amount.push(a.amount);
      slot.count += a.count;
      actualBy.set(a.categoryId, slot);
    } else {
      stray.amount.push(a.amount);
      stray.count += a.count;
    }
  }

  const groups = new Map<string, BudgetRow[]>();
  const push = (mainGroup: string, row: BudgetRow) => {
    const rows = groups.get(mainGroup);
    if (rows) rows.push(row);
    else groups.set(mainGroup, [row]);
  };

  for (const c of params.categories) {
    const expected = roundMoney(params.expected.get(c.id) ?? 0);
    const a = actualBy.get(c.id);
    const actual = sumMoney(a?.amount ?? []);
    const count = a?.count ?? 0;
    if (!c.isActive && expected === 0 && actual === 0 && count === 0) continue;
    push(c.mainGroup, {
      categoryId: c.id,
      name: c.name,
      expected,
      actual,
      variance: varianceOf(expected, actual),
      count,
      note: budgetNote(count),
    });
  }
  if (stray.count > 0) {
    const actual = sumMoney(stray.amount);
    push(OTHER_GROUP_NAME, {
      categoryId: null,
      name: "Uncategorized",
      expected: 0,
      actual,
      variance: varianceOf(0, actual),
      count: stray.count,
      note: budgetNote(stray.count),
    });
  }

  const built: BudgetGroup[] = [...groups.entries()].map(([mainGroup, rows]) => {
    const expected = sumMoney(rows.map((r) => r.expected));
    const actual = sumMoney(rows.map((r) => r.actual));
    return {
      mainGroup,
      rows,
      expected,
      actual,
      variance: varianceOf(expected, actual),
      count: rows.reduce((n, r) => n + r.count, 0),
    };
  });
  const expected = sumMoney(built.map((g) => g.expected));
  const actual = sumMoney(built.map((g) => g.actual));
  return {
    groups: built,
    totals: { expected, actual, variance: varianceOf(expected, actual), count: built.reduce((n, g) => n + g.count, 0) },
  };
}

/** Total approved expense / site area. Null until an area is set. */
export function costPerSqft(totalExpense: number, areaSqft: number | null): number | null {
  if (areaSqft === null || !(areaSqft > 0)) return null;
  return roundMoney(totalExpense / areaSqft);
}

/** Contracts block on the budget summary (handoff section 8). */
export function contractSummary(params: { committed: number; paid: number; expectedTotal: number }) {
  return {
    committed: roundMoney(params.committed),
    paid: roundMoney(params.paid),
    balance: leftToReimburse(params.committed, params.paid),
    uncommitted: leftToReimburse(params.expectedTotal, params.committed),
  };
}

/** Largest single Expected value we accept for one category (₹100 crore): catches typos, not real budgets. */
export const MAX_EXPECTED_AMOUNT = 1_000_000_000;

export const EXPECTED_FIELD_PREFIX = "expected:";

/**
 * Reads the Expected inputs of the budget form: every `expected:<categoryId>`
 * field. Blank = no budget (0). Returns the parsed amounts, or the first
 * error (naming the category id so the UI can say which row).
 */
export function parseExpectedFields(
  raw: Record<string, unknown>
): { ok: true; amounts: Map<string, number> } | { ok: false; error: string; categoryId: string } {
  const amounts = new Map<string, number>();
  for (const [key, value] of Object.entries(raw)) {
    if (!key.startsWith(EXPECTED_FIELD_PREFIX)) continue;
    const categoryId = key.slice(EXPECTED_FIELD_PREFIX.length);
    const text = typeof value === "string" ? value.trim() : "";
    if (text === "") {
      amounts.set(categoryId, 0);
      continue;
    }
    const n = parseAmount(text);
    if (n === null) return { ok: false, error: "Expected must be a number (up to 2 decimals).", categoryId };
    if (n > MAX_EXPECTED_AMOUNT) return { ok: false, error: "Expected looks too large. Please check it.", categoryId };
    amounts.set(categoryId, toPaise(n) / 100);
  }
  return { ok: true, amounts };
}
