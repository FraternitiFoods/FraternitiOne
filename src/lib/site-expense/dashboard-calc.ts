import { fromPaise, toPaise } from "./money";
import { addDaysKey, diffDays, istDateKey, monthStartKey } from "./dates";

/**
 * Dashboard numbers (handoff 5.17) that need a little logic. "Today / 7 days / month / chart" go by the
 * India day an entry was MADE (createdAt), not the typed expense date, so a typo date cannot skew them.
 * Totals count ALL entries, approved or not.
 */

export type FormEntryStamp = { createdAt: string | Date; amountPaid: number; taxInvoice: boolean | null };

const dayOf = (d: string | Date) => istDateKey(typeof d === "string" ? new Date(d) : d);

export type FormActivity = {
  todayCount: number;
  todayAmount: number;
  last7Count: number;
  last7Amount: number;
  monthCount: number;
  monthAmount: number;
  noTaxInvoice: number;
};

/** "Last 7 days" = today and the 6 days before it. */
export function formActivity(entries: readonly FormEntryStamp[], today: string): FormActivity {
  const from7 = addDaysKey(today, -6);
  const monthStart = monthStartKey(today);
  let todayCount = 0, last7Count = 0, monthCount = 0;
  let today$ = 0, last7$ = 0, month$ = 0, noTax = 0;
  for (const e of entries) {
    const d = dayOf(e.createdAt);
    const p = toPaise(e.amountPaid);
    if (d === today) { todayCount++; today$ += p; }
    if (d >= from7 && d <= today) { last7Count++; last7$ += p; }
    if (d >= monthStart && d <= today) { monthCount++; month$ += p; }
    if (e.taxInvoice === false) noTax++;
  }
  return {
    todayCount, todayAmount: fromPaise(today$),
    last7Count, last7Amount: fromPaise(last7$),
    monthCount, monthAmount: fromPaise(month$),
    noTaxInvoice: noTax,
  };
}

export type DayBar = { day: string; amount: number; count: number };

/** `days` bars ending today (oldest first), zero-filled. */
export function dailySeries(entries: readonly FormEntryStamp[], today: string, days = 14): DayBar[] {
  const map = new Map<string, { p: number; n: number }>();
  for (const e of entries) {
    const d = dayOf(e.createdAt);
    const cur = map.get(d) ?? { p: 0, n: 0 };
    cur.p += toPaise(e.amountPaid);
    cur.n += 1;
    map.set(d, cur);
  }
  const out: DayBar[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const day = addDaysKey(today, -i);
    const v = map.get(day);
    out.push({ day, amount: fromPaise(v?.p ?? 0), count: v?.n ?? 0 });
  }
  return out;
}

/** Sites whose latest entry is more than 7 days old (a site with no entries yet is not "silent"). */
export function silentSites<T extends { id: string; name: string; lastEntryDate: string | null }>(
  sites: readonly T[],
  today: string,
  days = 7
): T[] {
  return sites.filter((s) => s.lastEntryDate !== null && diffDays(s.lastEntryDate, today) >= days);
}

export type SiteTotals = { id: string; name: string; paid: number; received: number };

export const leftOf = (s: Pick<SiteTotals, "paid" | "received">) => fromPaise(toPaise(s.paid) - toPaise(s.received));

/** Top N sites by amount still to be reimbursed (descending). */
export function topByOutstanding(sites: readonly SiteTotals[], n = 10): (SiteTotals & { left: number })[] {
  return sites
    .map((s) => ({ ...s, left: leftOf(s) }))
    .sort((a, b) => b.left - a.left || a.name.localeCompare(b.name))
    .slice(0, n);
}

export type CategoryAgg = { categoryId: string | null; categoryText: string; paid: number; received: number; count: number };
export type CatRef = { id: string; name: string; groupName: string };
export type CategoryGroupRow = {
  groupName: string;
  paid: number;
  received: number;
  balance: number;
  count: number;
  /** 0..1 of the grand paid total */
  share: number;
  items: { name: string; paid: number; received: number; balance: number; count: number }[];
};

/** Group category sums under their main group; unknown categories go to "Others (not in list)". */
export function categoryTable(aggs: readonly CategoryAgg[], cats: readonly CatRef[]): { groups: CategoryGroupRow[]; total: number } {
  const byId = new Map(cats.map((c) => [c.id, c]));
  const groups = new Map<string, CategoryGroupRow>();
  let totalPaise = 0;
  const add = (groupName: string, name: string, a: CategoryAgg) => {
    const g = groups.get(groupName) ?? { groupName, paid: 0, received: 0, balance: 0, count: 0, share: 0, items: [] };
    const paid = toPaise(a.paid), rec = toPaise(a.received);
    g.paid = g.paid + paid; g.received = g.received + rec; g.count += a.count;
    const item = g.items.find((i) => i.name === name);
    if (item) { item.paid += paid; item.received += rec; item.count += a.count; }
    else g.items.push({ name, paid, received: rec, balance: 0, count: a.count });
    groups.set(groupName, g);
    totalPaise += paid;
  };
  for (const a of aggs) {
    const c = a.categoryId ? byId.get(a.categoryId) : undefined;
    if (c) add(c.groupName, c.name, a);
    else add("Others (not in list)", a.categoryText || "Others", a);
  }
  const out = [...groups.values()].map((g) => ({
    ...g,
    balance: fromPaise(g.paid - g.received),
    paid: fromPaise(g.paid),
    received: fromPaise(g.received),
    share: totalPaise > 0 ? g.paid / totalPaise : 0,
    items: g.items
      .map((i) => ({ name: i.name, paid: fromPaise(i.paid), received: fromPaise(i.received), balance: fromPaise(i.paid - i.received), count: i.count }))
      .sort((a, b) => b.paid - a.paid),
  }));
  out.sort((a, b) => groupNum(a.groupName) - groupNum(b.groupName));
  return { groups: out, total: fromPaise(totalPaise) };
}

function groupNum(name: string): number {
  const m = /^\s*(\d+)\./.exec(name);
  return m ? Number(m[1]) : 999;
}
