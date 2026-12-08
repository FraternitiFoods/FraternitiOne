import { leftToReimburse, sumMoney, toPaise } from "./site-expense-calc";

/**
 * Pure Token math (handoff section 11). A Token is one day's "send this money"
 * list. Every row has Requested and Given amounts in three columns, A / B / P,
 * and one Balance = requested - given. What A, B and P MEAN is not documented,
 * so nothing here depends on it: they are just three columns with editable
 * labels. No DB, no server-only: unit-tested.
 */

export const PAY_COLS = ["A", "B", "P"] as const;
export type PayCol = (typeof PAY_COLS)[number];
export type Amounts = Record<PayCol, number>;

export const TOKEN_SECTIONS = ["SITE", "VENDOR_CONTRACTORS", "OTHER_MISC"] as const;
export type TokenSection = (typeof TOKEN_SECTIONS)[number];
/** Sections whose lines are typed by hand on the Token page. */
export const MANUAL_SECTIONS: readonly TokenSection[] = ["VENDOR_CONTRACTORS", "OTHER_MISC"];

export const emptyAmounts = (): Amounts => ({ A: 0, B: 0, P: 0 });

export function isPayCol(value: string | null | undefined): value is PayCol {
  return value === "A" || value === "B" || value === "P";
}

export function addAmounts(a: Amounts, b: Amounts): Amounts {
  return {
    A: sumMoney([a.A, b.A]),
    B: sumMoney([a.B, b.B]),
    P: sumMoney([a.P, b.P]),
  };
}

export function totalOf(a: Amounts): number {
  return sumMoney([a.A, a.B, a.P]);
}

/** Balance = requested - given, over all three columns. Negative means more was given than requested. */
export function balanceOf(requested: Amounts, given: Amounts): number {
  return leftToReimburse(totalOf(requested), totalOf(given));
}

/** An entry's requested money sits in the column of its Pay Type. An unknown Pay Type requests nothing (and the row is not shown). */
export function requestedFromExpense(payType: string | null, amountPaid: number): Amounts {
  const out = emptyAmounts();
  if (isPayCol(payType)) out[payType] = amountPaid;
  return out;
}

/** The entry's Token Paid flag follows the Given amounts: paid once the given total reaches the requested amount. */
export function isTokenPaid(requestedTotal: number, givenTotal: number): boolean {
  return requestedTotal > 0 && toPaise(givenTotal) >= toPaise(requestedTotal);
}

/** An entry without a Token section goes to the Site section. */
export function normalizeSection(section: string | null | undefined): TokenSection {
  return (TOKEN_SECTIONS as readonly string[]).includes(section ?? "") ? (section as TokenSection) : "SITE";
}

export type TokenRow = {
  /** "e:<expenseId>" for an entry from the Entry Desk, "l:<lineId>" for a line typed on the Token page. */
  key: string;
  kind: "EXPENSE" | "LINE";
  id: string;
  section: TokenSection;
  siteId: string | null;
  siteName: string | null;
  filledBy: string | null;
  /** Calendar date shown on the row (entry date or line date). */
  date: string | null;
  location: string | null;
  particulars: string;
  requested: Amounts;
  given: Amounts;
};

export type Totals = { requested: Amounts; given: Amounts; requestedTotal: number; givenTotal: number; balance: number };

export function totalsOf(rows: readonly Pick<TokenRow, "requested" | "given">[]): Totals {
  const requested = rows.reduce((acc, r) => addAmounts(acc, r.requested), emptyAmounts());
  const given = rows.reduce((acc, r) => addAmounts(acc, r.given), emptyAmounts());
  return { requested, given, requestedTotal: totalOf(requested), givenTotal: totalOf(given), balance: balanceOf(requested, given) };
}

export type PersonGroup = { name: string; rows: TokenRow[]; totals: Totals };
export type SiteGroup = { siteId: string; siteName: string; people: PersonGroup[]; totals: Totals };

export type TokenSectionView = {
  section: TokenSection;
  rows: TokenRow[];
  /** Site section only: rows grouped by site, then by who filled them. */
  siteGroups: SiteGroup[];
  totals: Totals;
};

export type TokenView = { sections: TokenSectionView[]; grand: Totals; rowCount: number };

const byName = (a: string, b: string) => a.localeCompare(b, "en", { sensitivity: "base" });

/**
 * Lays rows out as the three sections. Site rows are grouped by site and then
 * by the person who filled them (handoff: "each group shows lines ... and a
 * total"). All totals are sums of the rows, so section totals and the grand
 * total always agree with what is on the page.
 */
export function buildToken(rows: readonly TokenRow[]): TokenView {
  const sections: TokenSectionView[] = TOKEN_SECTIONS.map((section) => {
    const own = rows.filter((r) => r.section === section);
    const siteGroups: SiteGroup[] = [];
    if (section === "SITE") {
      const bySite = new Map<string, TokenRow[]>();
      for (const r of own) {
        const key = r.siteId ?? "none";
        bySite.set(key, [...(bySite.get(key) ?? []), r]);
      }
      for (const [siteId, siteRows] of bySite) {
        const byPerson = new Map<string, TokenRow[]>();
        for (const r of siteRows) {
          const person = r.filledBy ?? "—";
          byPerson.set(person, [...(byPerson.get(person) ?? []), r]);
        }
        const people: PersonGroup[] = [...byPerson.entries()]
          .map(([name, personRows]) => ({ name, rows: personRows, totals: totalsOf(personRows) }))
          .sort((a, b) => byName(a.name, b.name));
        siteGroups.push({ siteId, siteName: siteRows[0].siteName ?? "Unknown site", people, totals: totalsOf(siteRows) });
      }
      siteGroups.sort((a, b) => byName(a.siteName, b.siteName));
    }
    return { section, rows: own, siteGroups, totals: totalsOf(own) };
  });
  return { sections, grand: totalsOf(rows), rowCount: rows.length };
}

/** "07 Dec 2026" -> used in file names and titles; the argument is YYYY-MM-DD. */
export function tokenFileName(date: string): string {
  return `Token-${date}.pdf`;
}

/** The previous / next calendar day of a YYYY-MM-DD date. */
export function shiftDay(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
