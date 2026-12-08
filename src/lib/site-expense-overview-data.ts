import "server-only";

import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { siteExpenseReportScope } from "@/lib/permissions";
import type { CurrentUser } from "@/lib/session";
import { APPROVED_WHERE, baseWhere, getActiveSlots, getVisibleSites } from "@/lib/site-expense-data";
import { effectiveCategoryId } from "@/lib/site-expense-budget-calc";
import { leftToReimburse, roundMoney, todayInIst } from "@/lib/site-expense-calc";
import {
  bucketDaily,
  buildCategoryReport,
  buildSiteCategoryGrid,
  istDayStartUtc,
  lastNDays,
  monthStartOf,
  shareRows,
  silentSites,
  sumLast,
  topSitesByLeft,
  type CategoryAmount,
  type SiteMoney,
} from "@/lib/site-expense-report-calc";
import { OTHER_GROUP_NAME } from "@/lib/site-expense-seed";

/**
 * Reads for the Overview and Reports pages. Every figure comes from one
 * place, the Expense table (not deleted rows), through the same `baseWhere`
 * the Entry Desk and ledgers use, so all pages agree. Overview counts ALL
 * entries; Reports can count all entries or approved ones only.
 */

export const CHART_DAYS = 14;
export const LATEST_ALL = 15;
export const LATEST_SITE = 10;
export const TOP_SITES = 10;

const dec = (v: Prisma.Decimal | null | undefined) => Number(v ?? 0);

async function getCategories() {
  const categories = await db.expenseCategory.findMany({
    select: { id: true, mainGroup: true, name: true, isActive: true },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
  });
  const fallbackId = categories.find((c) => c.mainGroup === OTHER_GROUP_NAME)?.id ?? null;
  return { categories, fallbackId };
}

type CategoryGroupRow = {
  budgetCategoryId: string | null;
  categoryId: string | null;
  _sum: { amountPaid: Prisma.Decimal | null; amountReceived: Prisma.Decimal | null };
  _count: { _all: number };
};

/** groupBy rows -> amounts attributed to the final category (Accounts' pick, else the form's, else the catch-all). */
function toCategoryAmounts(rows: readonly CategoryGroupRow[], fallbackId: string | null): CategoryAmount[] {
  return rows.map((r) => ({
    categoryId: effectiveCategoryId(r, fallbackId),
    paid: dec(r._sum.amountPaid),
    received: dec(r._sum.amountReceived),
    count: r._count._all,
  }));
}

export type LatestEntry = {
  id: string;
  siteId: string;
  siteName: string;
  enteredAt: string;
  particulars: string;
  filledBy: string;
  amountPaid: number;
  ticks: number;
  hasPhoto: boolean;
};

const LATEST_SELECT = {
  id: true,
  siteId: true,
  site: { select: { name: true } },
  enteredAt: true,
  particulars: true,
  filledBy: true,
  amountPaid: true,
  approvals: { where: { approved: true }, select: { slotId: true } },
  _count: { select: { files: { where: { kind: "BILL" } } } },
} satisfies Prisma.ExpenseSelect;

function toLatest(r: Prisma.ExpenseGetPayload<{ select: typeof LATEST_SELECT }>): LatestEntry {
  return {
    id: r.id,
    siteId: r.siteId,
    siteName: r.site.name,
    enteredAt: r.enteredAt.toISOString(),
    particulars: r.particulars,
    filledBy: r.filledBy,
    amountPaid: Number(r.amountPaid),
    ticks: r.approvals.length,
    hasPhoto: r._count.files > 0,
  };
}

/** Overview (handoff section 9). `requestedSiteId` only switches the site-specific blocks; unknown ids are ignored. */
export async function getOverview(user: Pick<CurrentUser, "id" | "role">, requestedSiteId: string | null, now: Date = new Date()) {
  const scope = siteExpenseReportScope(user);
  const base = baseWhere(scope, user.id);

  const sites = await getVisibleSites(user);
  const selected = sites.find((s) => s.id === requestedSiteId) ?? null;
  const siteBase: Prisma.ExpenseWhereInput | null = selected ? { AND: [base, { siteId: selected.id }] } : null;

  const today = todayInIst(now);
  const days = lastNDays(today, CHART_DAYS);
  const since = istDayStartUtc(days[0]);
  const monthStart = istDayStartUtc(monthStartOf(today));
  const emptyGroups: CategoryGroupRow[] = [];

  const [
    totals,
    siteGroups,
    allSiteNames,
    recent,
    month,
    noTaxInvoice,
    missingPhoto,
    catAll,
    catSite,
    payerAll,
    payerSite,
    modeAll,
    modeSite,
    latestAll,
    latestSite,
    { categories, fallbackId },
    slots,
    options,
  ] = await Promise.all([
    db.expense.aggregate({ where: base, _sum: { amountPaid: true, amountReceived: true }, _count: { _all: true } }),
    db.expense.groupBy({
      by: ["siteId"],
      where: base,
      _sum: { amountPaid: true, amountReceived: true },
      _count: { _all: true },
      _max: { enteredAt: true },
    }),
    db.site.findMany({ select: { id: true, name: true } }),
    db.expense.findMany({ where: { AND: [base, { enteredAt: { gte: since } }] }, select: { enteredAt: true, amountPaid: true } }),
    db.expense.aggregate({
      where: { AND: [base, { enteredAt: { gte: monthStart } }] },
      _sum: { amountPaid: true },
      _count: { _all: true },
    }),
    // Godown stock-outs are internal transfers, not purchases: they never have a tax invoice, so they are not a warning.
    db.expense.count({ where: { AND: [base, { taxInvoice: false }, { source: { not: "STOCK_OUT" } }] } }),
    // A missing bill photo is a warning for entries typed in the form; stock-outs have none by nature.
    db.expense.count({ where: { AND: [base, { source: { not: "STOCK_OUT" } }, { files: { none: { kind: "BILL" } } }] } }),
    db.expense.groupBy({
      by: ["budgetCategoryId", "categoryId"],
      where: base,
      _sum: { amountPaid: true, amountReceived: true },
      _count: { _all: true },
    }),
    siteBase
      ? db.expense.groupBy({
          by: ["budgetCategoryId", "categoryId"],
          where: siteBase,
          _sum: { amountPaid: true, amountReceived: true },
          _count: { _all: true },
        })
      : Promise.resolve(emptyGroups),
    db.expense.groupBy({ by: ["payer"], where: base, _sum: { amountPaid: true }, _count: { _all: true } }),
    siteBase ? db.expense.groupBy({ by: ["payer"], where: siteBase, _sum: { amountPaid: true }, _count: { _all: true } }) : Promise.resolve(null),
    db.expense.groupBy({ by: ["modeOfPayment"], where: base, _sum: { amountPaid: true }, _count: { _all: true } }),
    siteBase
      ? db.expense.groupBy({ by: ["modeOfPayment"], where: siteBase, _sum: { amountPaid: true }, _count: { _all: true } })
      : Promise.resolve(null),
    db.expense.findMany({ where: base, select: LATEST_SELECT, orderBy: [{ enteredAt: "desc" }, { id: "desc" }], take: LATEST_ALL }),
    siteBase
      ? db.expense.findMany({ where: siteBase, select: LATEST_SELECT, orderBy: [{ enteredAt: "desc" }, { id: "desc" }], take: LATEST_SITE })
      : Promise.resolve(null),
    getCategories(),
    getActiveSlots(),
    db.expenseOption.findMany({ select: { kind: true, value: true, label: true } }),
  ]);

  const names = new Map(allSiteNames.map((s) => [s.id, s.name]));
  const siteMoney: SiteMoney[] = siteGroups.map((g) => ({
    id: g.siteId,
    name: names.get(g.siteId) ?? "Unknown site",
    paid: dec(g._sum.amountPaid),
    received: dec(g._sum.amountReceived),
    count: g._count._all,
    lastEntryAt: g._max.enteredAt,
  }));

  const paid = roundMoney(dec(totals._sum.amountPaid));
  const received = roundMoney(dec(totals._sum.amountReceived));
  const daily = bucketDaily(recent.map((r) => ({ at: r.enteredAt, amount: Number(r.amountPaid) })), days);

  const labelOf = (kind: string, value: string) => options.find((o) => o.kind === kind && o.value === value)?.label ?? value;
  const split = (rows: { key: string; _sum: { amountPaid: Prisma.Decimal | null }; _count: { _all: number } }[], kind: string) =>
    shareRows(rows.map((r) => ({ key: r.key, paid: dec(r._sum.amountPaid), count: r._count._all }))).map((r) => ({ ...r, label: labelOf(kind, r.key) }));

  const selectedMoney = selected ? siteMoney.find((s) => s.id === selected.id) : null;

  return {
    scope,
    sites,
    selectedSite: selected,
    totals: { count: totals._count._all, paid, received, left: leftToReimburse(paid, received) },
    sitesTracked: siteMoney.length,
    activeSites: sites.length,
    today: sumLast(daily, 1),
    last7: sumLast(daily, 7),
    month: { paid: roundMoney(dec(month._sum.amountPaid)), count: month._count._all },
    noTaxInvoice,
    missingPhoto,
    silent: silentSites(siteMoney, now),
    daily,
    topSites: topSitesByLeft(siteMoney, TOP_SITES),
    categoryReport: buildCategoryReport({
      categories,
      all: toCategoryAmounts(catAll, fallbackId),
      site: toCategoryAmounts(catSite, fallbackId),
    }),
    payers: split(payerAll.map((r) => ({ key: r.payer, _sum: r._sum, _count: r._count })), "PAYER"),
    payersSite: payerSite ? split(payerSite.map((r) => ({ key: r.payer, _sum: r._sum, _count: r._count })), "PAYER") : null,
    modes: split(modeAll.map((r) => ({ key: r.modeOfPayment, _sum: r._sum, _count: r._count })), "MODE"),
    modesSite: modeSite ? split(modeSite.map((r) => ({ key: r.modeOfPayment, _sum: r._sum, _count: r._count })), "MODE") : null,
    siteSummary: selectedMoney
      ? {
          paid: roundMoney(selectedMoney.paid),
          received: roundMoney(selectedMoney.received),
          left: leftToReimburse(selectedMoney.paid, selectedMoney.received),
          count: selectedMoney.count,
        }
      : selected
        ? { paid: 0, received: 0, left: 0, count: 0 }
        : null,
    latestAll: latestAll.map(toLatest),
    latestSite: latestSite ? latestSite.map(toLatest) : null,
    slotCount: slots.length,
  };
}

export type Basis = "approved" | "all";

/** Reports (handoff section 5). "approved" is the budget view (any one tick); "all" counts every entry like the Overview. */
export async function getReports(user: Pick<CurrentUser, "id" | "role">, basis: Basis) {
  const scope = siteExpenseReportScope(user);
  const where: Prisma.ExpenseWhereInput = {
    AND: [baseWhere(scope, user.id), basis === "approved" ? APPROVED_WHERE : {}],
  };

  const [cells, siteAgg, catAgg, { categories, fallbackId }, siteRows] = await Promise.all([
    db.expense.groupBy({
      by: ["siteId", "budgetCategoryId", "categoryId"],
      where,
      _sum: { amountPaid: true },
    }),
    db.expense.groupBy({
      by: ["siteId"],
      where,
      _sum: { amountPaid: true, amountReceived: true },
      _count: { _all: true },
    }),
    db.expense.groupBy({
      by: ["budgetCategoryId", "categoryId"],
      where,
      _sum: { amountPaid: true, amountReceived: true },
      _count: { _all: true },
    }),
    getCategories(),
    db.site.findMany({ select: { id: true, name: true } }),
  ]);

  const names = new Map(siteRows.map((s) => [s.id, s.name]));
  const grid = buildSiteCategoryGrid({
    categories,
    sites: siteRows,
    cells: cells.map((c) => ({ siteId: c.siteId, categoryId: effectiveCategoryId(c, fallbackId), amount: dec(c._sum.amountPaid) })),
  });
  const siteTotals = siteAgg
    .map((g) => {
      const paid = roundMoney(dec(g._sum.amountPaid));
      const received = roundMoney(dec(g._sum.amountReceived));
      return { id: g.siteId, name: names.get(g.siteId) ?? "Unknown site", count: g._count._all, paid, received, left: leftToReimburse(paid, received) };
    })
    .sort((a, b) => b.paid - a.paid || a.name.localeCompare(b.name));
  const categoryReport = buildCategoryReport({ categories, all: toCategoryAmounts(catAgg, fallbackId), site: [] });

  return {
    basis,
    grid,
    siteTotals,
    categoryReport,
    totals: {
      count: siteTotals.reduce((n, s) => n + s.count, 0),
      paid: roundMoney(siteTotals.reduce((n, s) => n + Math.round(s.paid * 100), 0) / 100),
      received: roundMoney(siteTotals.reduce((n, s) => n + Math.round(s.received * 100), 0) / 100),
    },
  };
}
