// Tulsi Earnings: page-level aggregates built on calc.ts. Pure, no DB.
import { AS_OF_YEAR, cumulativeShare, openStores, renewalRows, sum, yearShare, type StoreLike } from "./calc";

export type CityRow = {
  city: string;
  tier: number;
  stores: number;
  royaltyThisYear: number;
  toDate: number;
  rightsPending: boolean;
};

export function cityRows<T extends StoreLike>(stores: readonly T[]): CityRow[] {
  const open = openStores(stores);
  const byCity = new Map<string, T[]>();
  for (const s of open) byCity.set(s.city, [...(byCity.get(s.city) ?? []), s]);
  return [...byCity.entries()]
    .map(([city, list]) => ({
      city,
      tier: Math.min(...list.map((s) => s.tier)),
      stores: list.length,
      royaltyThisYear: yearShare(list, AS_OF_YEAR).royalty,
      toDate: cumulativeShare(list, AS_OF_YEAR).total,
      rightsPending: list.some((s) => s.held),
    }))
    .sort((a, b) => b.royaltyThisYear - a.royaltyThisYear || b.stores - a.stores || a.city.localeCompare(b.city));
}

export function tierSummary<T extends StoreLike>(stores: readonly T[]) {
  const open = openStores(stores);
  const total = cumulativeShare(open, AS_OF_YEAR).total;
  return [1, 2, 3].map((tier) => {
    const list = open.filter((s) => s.tier === tier);
    const toDate = cumulativeShare(list, AS_OF_YEAR).total;
    return {
      tier,
      stores: list.length,
      thisYear: yearShare(list, AS_OF_YEAR).total,
      toDate,
      sharePct: total === 0 ? 0 : Math.round((toDate / total) * 100),
    };
  });
}

export function dashboardYears<T extends StoreLike>(stores: readonly T[]) {
  const open = openStores(stores);
  return Array.from({ length: AS_OF_YEAR }, (_, i) => {
    const b = yearShare(open, i + 1);
    return { year: i + 1, royalty: b.royalty, signups: b.fee + b.firstRenewal + b.secondRenewal, total: b.total };
  });
}

/** Renewal schedule grouped by licence year (first renewals years 10-14, second 19-20). */
export function renewalSchedule<T extends StoreLike>(stores: readonly T[]) {
  const rows = renewalRows(openStores(stores));
  const map = new Map<string, { year: number; kind: "First" | "Second"; stores: number; amount: number; status: "Upcoming" | "Later" }>();
  for (const r of rows) {
    if (r.firstYear) {
      const k = `F${r.firstYear}`;
      const e = map.get(k) ?? { year: r.firstYear, kind: "First" as const, stores: 0, amount: 0, status: r.firstStatus };
      map.set(k, { ...e, stores: e.stores + 1, amount: e.amount + r.firstAmount });
    }
    if (r.secondYear) {
      const k = `S${r.secondYear}`;
      const e = map.get(k) ?? { year: r.secondYear, kind: "Second" as const, stores: 0, amount: 0, status: r.secondStatus };
      map.set(k, { ...e, stores: e.stores + 1, amount: e.amount + r.secondAmount });
    }
  }
  return [...map.values()].sort((a, b) => a.year - b.year);
}

export { sum };
