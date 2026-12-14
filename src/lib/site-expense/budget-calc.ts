import { fromPaise, toPaise } from "./money";
import { isApproved } from "./entry-rules";
import type { EntryLite } from "./types";

/**
 * Site Budget (handoff 5.16). Till date counts APPROVED entries only, by Budget
 * Category. Entries whose category is not a known one go to "Others (not in list)"
 * so the grand total always equals the sum of approved entries.
 */

export type BudgetCategory = { id: string; groupName: string; name: string; sortOrder: number };

export type BudgetRow = {
  categoryId: string;
  name: string;
  tillDate: number;
  expected: number;
  /** Expected - Till date (negative = over budget). */
  variance: number;
  approvedCount: number;
};

export type BudgetGroup = {
  groupName: string;
  rows: BudgetRow[];
  tillDate: number;
  expected: number;
  variance: number;
};

export type SiteBudget = {
  groups: BudgetGroup[];
  others: { tillDate: number; count: number; names: string[] };
  tillDate: number;
  expected: number;
  variance: number;
  /** total / area, or null when no area is set. */
  costPerSqft: number | null;
};

export function groupSortKey(groupName: string): number {
  const m = /^\s*(\d+)\./.exec(groupName);
  return m ? Number(m[1]) : 999;
}

/** Entries that count towards a site budget: live, approved, this site, not an advance. */
export function budgetEntries(entries: readonly EntryLite[], siteId: string): EntryLite[] {
  return entries.filter((e) => !e.deleted && !e.isAdvance && e.siteId === siteId && isApproved(e.ticks));
}

export function buildSiteBudget(input: {
  siteId: string;
  entries: readonly EntryLite[];
  categories: readonly BudgetCategory[];
  /** categoryId -> expected rupees */
  expected: ReadonlyMap<string, number> | Record<string, number>;
  areaSqft: number | null;
}): SiteBudget {
  const expectedOf = (id: string): number => {
    const ex = input.expected;
    const v = ex instanceof Map ? ex.get(id) : (ex as Record<string, number>)[id];
    return v ?? 0;
  };
  const known = new Map(input.categories.map((c) => [c.id, c]));
  const tillByCat = new Map<string, { paise: number; count: number }>();
  let othersPaise = 0;
  let othersCount = 0;
  const otherNames = new Set<string>();
  for (const e of budgetEntries(input.entries, input.siteId)) {
    const paise = toPaise(e.amountPaid);
    if (e.categoryId && known.has(e.categoryId)) {
      const cur = tillByCat.get(e.categoryId) ?? { paise: 0, count: 0 };
      cur.paise += paise;
      cur.count += 1;
      tillByCat.set(e.categoryId, cur);
    } else {
      othersPaise += paise;
      othersCount += 1;
      if (e.categoryText) otherNames.add(e.categoryText);
    }
  }

  const byGroup = new Map<string, BudgetCategory[]>();
  for (const c of input.categories) {
    const list = byGroup.get(c.groupName) ?? [];
    list.push(c);
    byGroup.set(c.groupName, list);
  }
  const groups: BudgetGroup[] = [...byGroup.entries()]
    .sort((a, b) => groupSortKey(a[0]) - groupSortKey(b[0]) || a[0].localeCompare(b[0]))
    .map(([groupName, cats]) => {
      const rows: BudgetRow[] = cats
        .slice()
        .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name))
        .map((c) => {
          const till = tillByCat.get(c.id) ?? { paise: 0, count: 0 };
          const exp = toPaise(expectedOf(c.id));
          return {
            categoryId: c.id,
            name: c.name,
            tillDate: fromPaise(till.paise),
            expected: fromPaise(exp),
            variance: fromPaise(exp - till.paise),
            approvedCount: till.count,
          };
        });
      const till = rows.reduce((s, r) => s + toPaise(r.tillDate), 0);
      const exp = rows.reduce((s, r) => s + toPaise(r.expected), 0);
      return { groupName, rows, tillDate: fromPaise(till), expected: fromPaise(exp), variance: fromPaise(exp - till) };
    });

  const tillTotal = groups.reduce((s, g) => s + toPaise(g.tillDate), 0) + othersPaise;
  const expTotal = groups.reduce((s, g) => s + toPaise(g.expected), 0);
  return {
    groups,
    others: { tillDate: fromPaise(othersPaise), count: othersCount, names: [...otherNames].sort() },
    tillDate: fromPaise(tillTotal),
    expected: fromPaise(expTotal),
    variance: fromPaise(expTotal - tillTotal),
    costPerSqft: input.areaSqft && input.areaSqft > 0 ? fromPaise(tillTotal) / input.areaSqft : null,
  };
}

/** Contracts block of the budget header (committed, paid, balance, uncommitted). */
export function contractBlock(input: { expected: number; contracts: readonly { price: number; paid: number }[] }) {
  const committed = input.contracts.reduce((s, c) => s + toPaise(c.price), 0);
  const paid = input.contracts.reduce((s, c) => s + toPaise(c.paid), 0);
  return {
    committed: fromPaise(committed),
    paid: fromPaise(paid),
    balance: fromPaise(committed - paid),
    uncommitted: fromPaise(toPaise(input.expected) - committed),
  };
}
