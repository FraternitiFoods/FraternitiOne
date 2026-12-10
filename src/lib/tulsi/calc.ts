// Tulsi Earnings: pure calculation rules (integer rupees only, no floats).
// Used by the pages and by `pnpm tulsi:check`. No DB or framework imports here.

export const AS_OF_YEAR = 5;
export const LICENCE_YEARS = 20;

export const OPENING_FEE = 150_000;
export const ROYALTY_FIRST_YEAR = 54_000;
export const ROYALTY_FULL_YEAR = 108_000;
export const FIRST_RENEWAL = 250_000;
export const SECOND_RENEWAL = 375_000;
/** Participant share per full month at Rs 30 L sales. */
export const PER_MONTH_AT_30L = 9_000;

export type StoreLike = {
  city: string;
  tier: number;
  openYear: number;
  held: boolean;
};

export type ShareBreakdown = {
  fee: number;
  royalty: number;
  firstRenewal: number;
  secondRenewal: number;
  total: number;
};

const ZERO: ShareBreakdown = { fee: 0, royalty: 0, firstRenewal: 0, secondRenewal: 0, total: 0 };

/** Participant share from one store in licence year `year`, split by source. */
export function storeShare(openYear: number, year: number): ShareBreakdown {
  if (year < openYear || year > LICENCE_YEARS) return ZERO;
  const fee = year === openYear ? OPENING_FEE : 0;
  const royalty = year === openYear ? ROYALTY_FIRST_YEAR : ROYALTY_FULL_YEAR;
  const firstRenewal = year === openYear + 9 ? FIRST_RENEWAL : 0;
  const secondRenewal = year === openYear + 18 ? SECOND_RENEWAL : 0;
  return { fee, royalty, firstRenewal, secondRenewal, total: fee + royalty + firstRenewal + secondRenewal };
}

/** Sum of storeShare over a set of stores for one year. */
export function yearShare(stores: readonly StoreLike[], year: number): ShareBreakdown {
  const out = { fee: 0, royalty: 0, firstRenewal: 0, secondRenewal: 0, total: 0 };
  for (const s of stores) {
    const b = storeShare(s.openYear, year);
    out.fee += b.fee;
    out.royalty += b.royalty;
    out.firstRenewal += b.firstRenewal;
    out.secondRenewal += b.secondRenewal;
    out.total += b.total;
  }
  return out;
}

/** Total share for years 1..LICENCE_YEARS (index 0 = year 1). */
export function yearlyTotals(stores: readonly StoreLike[]): number[] {
  return Array.from({ length: LICENCE_YEARS }, (_, i) => yearShare(stores, i + 1).total);
}

/** Stores that have opened by the as-of year. */
export function openStores<T extends StoreLike>(stores: readonly T[]): T[] {
  return stores.filter((s) => s.openYear <= AS_OF_YEAR);
}

/** Cumulative share over years 1..toYear for the given stores. */
export function cumulativeShare(stores: readonly StoreLike[], toYear: number): ShareBreakdown {
  const out = { fee: 0, royalty: 0, firstRenewal: 0, secondRenewal: 0, total: 0 };
  for (let y = 1; y <= Math.min(toYear, LICENCE_YEARS); y++) {
    const b = yearShare(stores, y);
    out.fee += b.fee;
    out.royalty += b.royalty;
    out.firstRenewal += b.firstRenewal;
    out.secondRenewal += b.secondRenewal;
    out.total += b.total;
  }
  return out;
}

/** Year of the next renewal after the as-of year, or null if none within the licence. */
export function nextRenewalYear(openYear: number): number | null {
  for (const y of [openYear + 9, openYear + 18]) {
    if (y > AS_OF_YEAR && y <= LICENCE_YEARS) return y;
  }
  return null;
}

export type RenewalStatus = "Upcoming" | "Later";

/** First renewals (years 10-14) show "Upcoming", second renewals (years 19-20) show "Later". */
export function renewalRows(stores: readonly StoreLike[]) {
  return stores.map((s) => {
    const first = s.openYear + 9 <= LICENCE_YEARS ? s.openYear + 9 : null;
    const second = s.openYear + 18 <= LICENCE_YEARS ? s.openYear + 18 : null;
    return {
      store: s,
      firstYear: first,
      firstAmount: first ? FIRST_RENEWAL : 0,
      firstStatus: "Upcoming" as RenewalStatus,
      secondYear: second,
      secondAmount: second ? SECOND_RENEWAL : 0,
      secondStatus: "Later" as RenewalStatus,
    };
  });
}

export function sum(values: readonly number[]): number {
  return values.reduce((a, b) => a + b, 0);
}
