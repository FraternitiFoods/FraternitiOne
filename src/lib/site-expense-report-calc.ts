import { OTHER_GROUP_NAME } from "./site-expense-seed";
import { daysSince, leftToReimburse, roundMoney, sumMoney, toPaise } from "./site-expense-calc";

/**
 * Pure math for the Overview dashboard and the Reports page (handoff
 * sections 9 and 5). Every figure is derived from rows that the data layer
 * reads from the Expense table, so Overview, Reports, the Entry Desk and the
 * Budget always agree. No DB, no server-only: unit-tested.
 */

// ---------------------------------------------------------------- days ----

/** The calendar day (YYYY-MM-DD) an instant falls on in India. */
export function istDayKey(at: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(at);
}

/** The instant an Indian calendar day starts (00:00 IST), for `>=` filters on timestamps. */
export function istDayStartUtc(day: string): Date {
  return new Date(`${day}T00:00:00+05:30`);
}

/** The last `n` days ending at `today`, oldest first: lastNDays("2026-12-07", 3) = Dec 5, 6, 7. */
export function lastNDays(today: string, n: number): string[] {
  const end = new Date(`${today}T00:00:00.000Z`);
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(end);
    d.setUTCDate(end.getUTCDate() - (n - 1 - i));
    return d.toISOString().slice(0, 10);
  });
}

/** First day of the month `today` is in. */
export function monthStartOf(today: string): string {
  return `${today.slice(0, 8)}01`;
}

export type DailyPoint = { date: string; paid: number; count: number };

/** One point per day in `days` (zeros for quiet days); entries outside the window are ignored. */
export function bucketDaily(entries: ReadonlyArray<{ at: Date; amount: number }>, days: readonly string[]): DailyPoint[] {
  const paise = new Map(days.map((d) => [d, { paid: 0, count: 0 }]));
  for (const e of entries) {
    const slot = paise.get(istDayKey(e.at));
    if (!slot) continue;
    slot.paid += toPaise(e.amount);
    slot.count += 1;
  }
  return days.map((date) => ({ date, paid: (paise.get(date)?.paid ?? 0) / 100, count: paise.get(date)?.count ?? 0 }));
}

/** Total of the last `n` points of a series. */
export function sumLast(points: readonly DailyPoint[], n: number): { paid: number; count: number } {
  const tail = points.slice(-n);
  return { paid: sumMoney(tail.map((p) => p.paid)), count: tail.reduce((c, p) => c + p.count, 0) };
}

// --------------------------------------------------------------- shares ----

/** Share of a total as a percentage with one decimal; 0 when there is no total. */
export function percentOf(part: number, total: number): number {
  if (!(total > 0)) return 0;
  return Math.round((part / total) * 1000) / 10;
}

export type ShareRow = { key: string; paid: number; count: number; pct: number };

/** "Paid by payer / mode": biggest first, each with its share of the total. */
export function shareRows(items: ReadonlyArray<{ key: string; paid: number; count: number }>): ShareRow[] {
  const total = sumMoney(items.map((i) => i.paid));
  return items
    .map((i) => ({ ...i, pct: percentOf(i.paid, total) }))
    .sort((a, b) => b.paid - a.paid || a.key.localeCompare(b.key));
}

// ---------------------------------------------------------------- sites ----

export type SiteMoney = {
  id: string;
  name: string;
  paid: number;
  received: number;
  count: number;
  lastEntryAt: Date | null;
};

export type SiteMoneyWithLeft = SiteMoney & { left: number };

/** Top sites by money still owed to supervisors; sites that owe nothing are left out. */
export function topSitesByLeft(sites: readonly SiteMoney[], limit: number): SiteMoneyWithLeft[] {
  return sites
    .map((s) => ({ ...s, left: leftToReimburse(s.paid, s.received) }))
    .filter((s) => s.left > 0)
    .sort((a, b) => b.left - a.left || b.paid - a.paid || a.name.localeCompare(b.name))
    .slice(0, limit);
}

export const SILENT_AFTER_DAYS = 7;

/** Sites that had entries before but none for `threshold` days or more, longest silence first. Sites with no entries at all are not "silent". */
export function silentSites(
  sites: readonly SiteMoney[],
  now: Date = new Date(),
  threshold: number = SILENT_AFTER_DAYS
): { id: string; name: string; days: number }[] {
  const out: { id: string; name: string; days: number }[] = [];
  for (const s of sites) {
    const days = daysSince(s.lastEntryAt, now);
    if (days !== null && days >= threshold) out.push({ id: s.id, name: s.name, days });
  }
  return out.sort((a, b) => b.days - a.days || a.name.localeCompare(b.name));
}

// ------------------------------------------------------------ categories ----

export type ReportCategory = { id: string; mainGroup: string; name: string; isActive: boolean };

/** Entries of one category, already attributed to its final category id (null = none). */
export type CategoryAmount = { categoryId: string | null; paid: number; received: number; count: number };

type Acc = { paid: number; received: number; count: number };
const emptyAcc = (): Acc => ({ paid: 0, received: 0, count: 0 });

function accumulate(items: readonly CategoryAmount[], known: ReadonlySet<string>) {
  const byId = new Map<string, Acc>();
  const stray = emptyAcc();
  for (const it of items) {
    const acc = it.categoryId && known.has(it.categoryId) ? (byId.get(it.categoryId) ?? emptyAcc()) : stray;
    acc.paid += toPaise(it.paid);
    acc.received += toPaise(it.received);
    acc.count += it.count;
    if (it.categoryId && known.has(it.categoryId)) byId.set(it.categoryId, acc);
  }
  return { byId, stray };
}

export type CategoryReportRow = {
  /** Null only for the synthetic "Uncategorized" row. */
  categoryId: string | null;
  name: string;
  paid: number;
  received: number;
  left: number;
  count: number;
  /** Share of all paid money. */
  pct: number;
  /** Same figures for the selected site (zeros when no site is selected). */
  sitePaid: number;
  siteCount: number;
  /** Share of the selected site's paid money. */
  sitePct: number;
};

export type CategoryReportGroup = {
  mainGroup: string;
  rows: CategoryReportRow[];
  paid: number;
  received: number;
  left: number;
  count: number;
  pct: number;
  sitePaid: number;
  siteCount: number;
  sitePct: number;
};

export type CategoryReport = {
  groups: CategoryReportGroup[];
  totals: { paid: number; received: number; left: number; count: number; sitePaid: number; siteCount: number };
};

/**
 * The Overview's category-wise table: every entry (approved or not) by its
 * final category, with the selected site's figures beside it. A category that
 * is switched off still shows while it holds money; entries with no usable
 * category land in an "Uncategorized" row, so totals equal the sum of entries.
 */
export function buildCategoryReport(params: {
  categories: readonly ReportCategory[];
  all: readonly CategoryAmount[];
  site: readonly CategoryAmount[];
}): CategoryReport {
  const known = new Set(params.categories.map((c) => c.id));
  const all = accumulate(params.all, known);
  const site = accumulate(params.site, known);

  const totalPaid = sumMoney(
    [...all.byId.values(), all.stray].map((a) => a.paid / 100)
  );
  const sitePaidTotal = sumMoney([...site.byId.values(), site.stray].map((a) => a.paid / 100));

  const rowFor = (categoryId: string | null, name: string, a: Acc, s: Acc): CategoryReportRow => {
    const paid = a.paid / 100;
    const received = a.received / 100;
    const sitePaid = s.paid / 100;
    return {
      categoryId,
      name,
      paid,
      received,
      left: leftToReimburse(paid, received),
      count: a.count,
      pct: percentOf(paid, totalPaid),
      sitePaid,
      siteCount: s.count,
      sitePct: percentOf(sitePaid, sitePaidTotal),
    };
  };

  const groups = new Map<string, CategoryReportRow[]>();
  const push = (mainGroup: string, row: CategoryReportRow) => {
    const rows = groups.get(mainGroup);
    if (rows) rows.push(row);
    else groups.set(mainGroup, [row]);
  };
  for (const c of params.categories) {
    const a = all.byId.get(c.id) ?? emptyAcc();
    const s = site.byId.get(c.id) ?? emptyAcc();
    // A spend table lists what was spent: categories with no entries stay out (active or not).
    if (a.count === 0 && s.count === 0) continue;
    push(c.mainGroup, rowFor(c.id, c.name, a, s));
  }
  if (all.stray.count > 0 || site.stray.count > 0) {
    push(OTHER_GROUP_NAME, rowFor(null, "Uncategorized", all.stray, site.stray));
  }

  const built: CategoryReportGroup[] = [...groups.entries()].map(([mainGroup, rows]) => {
    const paid = sumMoney(rows.map((r) => r.paid));
    const received = sumMoney(rows.map((r) => r.received));
    const sitePaid = sumMoney(rows.map((r) => r.sitePaid));
    return {
      mainGroup,
      rows,
      paid,
      received,
      left: leftToReimburse(paid, received),
      count: rows.reduce((n, r) => n + r.count, 0),
      pct: percentOf(paid, totalPaid),
      sitePaid,
      siteCount: rows.reduce((n, r) => n + r.siteCount, 0),
      sitePct: percentOf(sitePaid, sitePaidTotal),
    };
  });
  const paid = sumMoney(built.map((g) => g.paid));
  const received = sumMoney(built.map((g) => g.received));
  return {
    groups: built,
    totals: {
      paid,
      received,
      left: leftToReimburse(paid, received),
      count: built.reduce((n, g) => n + g.count, 0),
      sitePaid: sumMoney(built.map((g) => g.sitePaid)),
      siteCount: built.reduce((n, g) => n + g.siteCount, 0),
    },
  };
}

// ------------------------------------------------------- category x site ----

export type GridCell = { siteId: string; categoryId: string | null; amount: number };

export type SiteCategoryGrid = {
  /** Sites that have any amount, by name. */
  columns: { id: string; name: string; total: number }[];
  groups: {
    mainGroup: string;
    rows: { categoryId: string | null; name: string; byColumn: number[]; total: number }[];
    byColumn: number[];
    total: number;
  }[];
  totals: { byColumn: number[]; total: number };
};

/**
 * Reports grid (handoff section 5): categories down, sites across. Empty rows
 * and empty site columns are left out so a 60-site, 65-category sheet stays
 * readable. Every total is a sum of the cells, so rows, columns and the grand
 * total always agree.
 */
export function buildSiteCategoryGrid(params: {
  categories: readonly ReportCategory[];
  sites: readonly { id: string; name: string }[];
  cells: readonly GridCell[];
}): SiteCategoryGrid {
  const known = new Set(params.categories.map((c) => c.id));
  const STRAY = "__stray__";
  // paise per (category, site)
  const cell = new Map<string, Map<string, number>>();
  const siteTotals = new Map<string, number>();
  for (const c of params.cells) {
    const catKey = c.categoryId && known.has(c.categoryId) ? c.categoryId : STRAY;
    const row = cell.get(catKey) ?? new Map<string, number>();
    row.set(c.siteId, (row.get(c.siteId) ?? 0) + toPaise(c.amount));
    cell.set(catKey, row);
    siteTotals.set(c.siteId, (siteTotals.get(c.siteId) ?? 0) + toPaise(c.amount));
  }

  const columns = params.sites
    .filter((s) => (siteTotals.get(s.id) ?? 0) !== 0)
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((s) => ({ id: s.id, name: s.name, total: (siteTotals.get(s.id) ?? 0) / 100 }));

  const makeRow = (categoryId: string | null, name: string, byCat: Map<string, number> | undefined) => {
    const byColumn = columns.map((col) => (byCat?.get(col.id) ?? 0) / 100);
    return { categoryId, name, byColumn, total: sumMoney(byColumn) };
  };

  const groups = new Map<string, ReturnType<typeof makeRow>[]>();
  const push = (mainGroup: string, row: ReturnType<typeof makeRow>) => {
    if (row.total === 0 && row.byColumn.every((v) => v === 0)) return;
    const rows = groups.get(mainGroup);
    if (rows) rows.push(row);
    else groups.set(mainGroup, [row]);
  };
  for (const c of params.categories) push(c.mainGroup, makeRow(c.id, c.name, cell.get(c.id)));
  if (cell.has(STRAY)) push(OTHER_GROUP_NAME, makeRow(null, "Uncategorized", cell.get(STRAY)));

  const built = [...groups.entries()].map(([mainGroup, rows]) => {
    const byColumn = columns.map((_, i) => sumMoney(rows.map((r) => r.byColumn[i])));
    return { mainGroup, rows, byColumn, total: sumMoney(byColumn) };
  });
  const byColumn = columns.map((_, i) => sumMoney(built.map((g) => g.byColumn[i])));
  return { columns, groups: built, totals: { byColumn, total: sumMoney(byColumn) } };
}

/** Rounds a money figure for compact chart labels: 1250 -> "1.3k", 2500000 -> "25L". Indian units. */
export function compactMoney(value: number): string {
  const v = roundMoney(value);
  const abs = Math.abs(v);
  const trim = (n: number) => (Math.round(n * 10) / 10).toString();
  if (abs >= 10_000_000) return `${trim(v / 10_000_000)}Cr`;
  if (abs >= 100_000) return `${trim(v / 100_000)}L`;
  if (abs >= 1000) return `${trim(v / 1000)}k`;
  return trim(v);
}
