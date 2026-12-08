import "server-only";

import { db } from "@/lib/db";
import {
  buildBudget,
  contractSummary,
  costPerSqft,
  effectiveCategoryId,
  type BudgetActual,
} from "@/lib/site-expense-budget-calc";
import { OTHER_GROUP_NAME } from "@/lib/site-expense-seed";
import { sumMoney } from "@/lib/site-expense-calc";
import type { Prisma } from "@prisma/client";
import { canAdminSiteExpense, siteExpenseScope } from "@/lib/permissions";
import type { CurrentUser } from "@/lib/session";
import {
  ENTRY_DESK_PAGE_SIZE,
  type EntryDeskFilters,
} from "@/lib/site-expense-input";
import { dbDateToIso, daysSince, isoToDbDate, leftToReimburse, roundMoney, type ExpenseScope } from "@/lib/site-expense-calc";
import { ensureSiteExpenseSeed } from "@/lib/site-expense-ensure";
import { SEED_APPROVER_SLOTS, SEED_CATEGORIES, SEED_OPTIONS } from "@/lib/site-expense-seed";

/**
 * Creates the starting categories / slots / option lists the first time they
 * are needed. Cheap after that: a count check, no writes. Rows are never
 * deleted (only deactivated), so "fewer rows than the seed" can only mean
 * "not seeded yet".
 */
export async function ensureSiteExpenseReady(): Promise<void> {
  const [categories, slots, options] = await Promise.all([
    db.expenseCategory.count(),
    db.approverSlot.count(),
    db.expenseOption.count(),
  ]);
  if (
    categories < SEED_CATEGORIES.length ||
    slots < SEED_APPROVER_SLOTS.length ||
    options < SEED_OPTIONS.length
  ) {
    await ensureSiteExpenseSeed(db);
  }
}

/** Everything the Settings page shows. */
export async function getSiteExpenseSettings() {
  const [categories, slots, options, users, sites, access] = await Promise.all([
    db.expenseCategory.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }] }),
    db.approverSlot.findMany({ orderBy: { sortOrder: "asc" } }),
    db.expenseOption.findMany({ orderBy: [{ kind: "asc" }, { sortOrder: "asc" }, { label: "asc" }] }),
    db.user.findMany({
      where: { isActive: true, role: { not: "FRANCHISEE" } },
      select: { id: true, name: true, email: true },
      orderBy: { name: "asc" },
    }),
    db.site.findMany({
      where: { isActive: true },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    }),
    db.siteExpenseSiteAccess.findMany({
      select: {
        id: true,
        user: { select: { name: true, email: true } },
        site: { select: { name: true } },
      },
      orderBy: [{ user: { name: "asc" } }, { site: { name: "asc" } }],
    }),
  ]);
  return { categories, slots, options, users, sites, access };
}

export type SiteExpenseSettings = Awaited<ReturnType<typeof getSiteExpenseSettings>>;

// ---------------------------------------------------------------------------
// Phase 2: expense reads (handoff sections 6-8).
// ---------------------------------------------------------------------------
/** Prisma mirror of `isApproved` in site-expense-calc.ts (any one tick). Phase 3 budget queries must use this. */
export const APPROVED_WHERE = { approvals: { some: { approved: true } } } satisfies Prisma.ExpenseWhereInput;

export type SlotInfo = { id: string; key: string; label: string; userId: string | null };

/** Active approver slots, in tick order. */
export async function getActiveSlots(): Promise<SlotInfo[]> {
  return db.approverSlot.findMany({
    where: { isActive: true },
    select: { id: true, key: true, label: true, userId: true },
    orderBy: { sortOrder: "asc" },
  });
}

/** Sites this user may enter expenses for / see: Admin = all active sites, others = their access rows. */
export async function getUsableSites(user: Pick<CurrentUser, "id" | "role">): Promise<{ id: string; name: string }[]> {
  if (canAdminSiteExpense(user)) {
    return db.site.findMany({ where: { isActive: true }, select: { id: true, name: true }, orderBy: { name: "asc" } });
  }
  return db.site.findMany({
    where: { isActive: true, siteExpenseAccess: { some: { userId: user.id } } },
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  });
}

/**
 * Sites this user may LOOK AT (filters, site lists): every active site for
 * roles that see all entries or administer the module, otherwise only the
 * sites they were given. (`getUsableSites` above is for who may ADD to a site.)
 */
export async function getVisibleSites(user: Pick<CurrentUser, "id" | "role">): Promise<{ id: string; name: string }[]> {
  if (siteExpenseScope(user) === "ALL" || canAdminSiteExpense(user)) {
    return db.site.findMany({ where: { isActive: true }, select: { id: true, name: true }, orderBy: { name: "asc" } });
  }
  return getUsableSites(user);
}

export async function canUseSite(user: Pick<CurrentUser, "id" | "role">, siteId: string): Promise<boolean> {
  if (canAdminSiteExpense(user)) {
    return (await db.site.count({ where: { id: siteId, isActive: true } })) > 0;
  }
  return (await db.site.count({ where: { id: siteId, isActive: true, siteExpenseAccess: { some: { userId: user.id } } } })) > 0;
}

export type CategoryChoice = { id: string; mainGroup: string; name: string; formGroup: string };

/** Everything the form and the Entry Desk dropdowns need. Inactive rows are hidden from new entries. */
export async function getExpenseLists() {
  const [categories, options] = await Promise.all([
    db.expenseCategory.findMany({
      where: { isActive: true },
      select: { id: true, mainGroup: true, name: true, formGroup: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    }),
    db.expenseOption.findMany({
      where: { isActive: true },
      select: { kind: true, value: true, label: true },
      orderBy: [{ sortOrder: "asc" }, { label: "asc" }],
    }),
  ]);
  const pick = (kind: string) => options.filter((o) => o.kind === kind).map(({ value, label }) => ({ value, label }));
  return {
    categories: categories as CategoryChoice[],
    payers: pick("PAYER"),
    modes: pick("MODE"),
    payTypes: pick("PAY_TYPE"),
    tokenSections: pick("TOKEN_SECTION"),
  };
}

export type ExpenseFileRef = { id: string; fileName: string; mimeType: string };
export type ExpenseTick = { slotId: string; approved: boolean; byName: string | null; at: string };

/** Plain, serialisable row for the Entry Desk / ledger tables and the row dialog. */
export type ExpenseRow = {
  id: string;
  siteId: string;
  siteName: string;
  enteredAt: string;
  expenseDate: string;
  filledBy: string;
  particulars: string;
  travelRoute: string | null;
  details: string | null;
  vendorBillDetails: string | null;
  payer: string;
  modeOfPayment: string;
  amountPaid: number;
  amountReceived: number;
  taxInvoice: boolean;
  budgetCategoryId: string | null;
  budgetCategoryName: string | null;
  payType: string | null;
  tokenDate: string | null;
  tokenSection: string | null;
  contractId: string | null;
  /** "C-001 · Sharma Civil" when the entry is tagged to a contract. */
  contractLabel: string | null;
  source: "FORM" | "MANUAL" | "STOCK_OUT";
  bills: ExpenseFileRef[];
  proofs: ExpenseFileRef[];
  ticks: ExpenseTick[];
};

const ROW_SELECT = {
  id: true,
  siteId: true,
  site: { select: { name: true } },
  enteredAt: true,
  expenseDate: true,
  filledBy: true,
  particulars: true,
  travelRoute: true,
  details: true,
  vendorBillDetails: true,
  payer: true,
  modeOfPayment: true,
  amountPaid: true,
  amountReceived: true,
  taxInvoice: true,
  budgetCategoryId: true,
  budgetCategory: { select: { name: true } },
  payType: true,
  tokenDate: true,
  tokenSection: true,
  contractId: true,
  contract: { select: { code: true, contractorName: true } },
  source: true,
  files: { select: { id: true, kind: true, fileName: true, mimeType: true }, orderBy: { uploadedAt: "asc" } },
  approvals: { select: { slotId: true, approved: true, at: true, by: { select: { name: true } } } },
} satisfies Prisma.ExpenseSelect;

type RowRecord = Prisma.ExpenseGetPayload<{ select: typeof ROW_SELECT }>;

function toRow(r: RowRecord): ExpenseRow {
  return {
    id: r.id,
    siteId: r.siteId,
    siteName: r.site.name,
    enteredAt: r.enteredAt.toISOString(),
    expenseDate: dbDateToIso(r.expenseDate),
    filledBy: r.filledBy,
    particulars: r.particulars,
    travelRoute: r.travelRoute,
    details: r.details,
    vendorBillDetails: r.vendorBillDetails,
    payer: r.payer,
    modeOfPayment: r.modeOfPayment,
    amountPaid: Number(r.amountPaid),
    amountReceived: Number(r.amountReceived),
    taxInvoice: r.taxInvoice,
    budgetCategoryId: r.budgetCategoryId,
    budgetCategoryName: r.budgetCategory?.name ?? null,
    payType: r.payType,
    tokenDate: r.tokenDate ? dbDateToIso(r.tokenDate) : null,
    tokenSection: r.tokenSection,
    contractId: r.contractId,
    contractLabel: r.contract ? `${r.contract.code} · ${r.contract.contractorName}` : null,
    source: r.source,
    bills: r.files.filter((f) => f.kind === "BILL").map(({ id, fileName, mimeType }) => ({ id, fileName, mimeType })),
    proofs: r.files.filter((f) => f.kind === "PROOF").map(({ id, fileName, mimeType }) => ({ id, fileName, mimeType })),
    ticks: r.approvals.map((a) => ({ slotId: a.slotId, approved: a.approved, byName: a.by?.name ?? null, at: a.at.toISOString() })),
  };
}

/** The base filter for every expense read: never deleted rows, and a supervisor only sees their own. */
export function baseWhere(scope: ExpenseScope, userId: string): Prisma.ExpenseWhereInput {
  const where: Prisma.ExpenseWhereInput = { deletedAt: null };
  if (scope === "OWN") where.createdByUserId = userId;
  if (scope === "NONE") where.id = "__none__"; // belt and braces; pages 403 first
  return where;
}

/** Entry Desk filters -> Prisma where (handoff section 7). */
export function buildEntryDeskWhere(
  scope: ExpenseScope,
  userId: string,
  filters: EntryDeskFilters,
  slotIds: string[]
): Prisma.ExpenseWhereInput {
  const and: Prisma.ExpenseWhereInput[] = [baseWhere(scope, userId)];
  if (filters.siteId) and.push({ siteId: filters.siteId });
  if (filters.payer) and.push({ payer: filters.payer });
  if (filters.from || filters.to) {
    and.push({
      expenseDate: {
        ...(filters.from ? { gte: isoToDbDate(filters.from) } : {}),
        ...(filters.to ? { lte: isoToDbDate(filters.to) } : {}),
      },
    });
  }
  // "Category" matches the final (budget) category when Accounts set one, else the form's choice.
  if (filters.categoryId) {
    and.push({
      OR: [
        { budgetCategoryId: filters.categoryId },
        { budgetCategoryId: null, categoryId: filters.categoryId },
      ],
    });
  }
  if (filters.photo === "yes") and.push({ files: { some: { kind: "BILL" } } });
  if (filters.photo === "no") and.push({ files: { none: { kind: "BILL" } } });
  if (filters.noTaxInvoice) and.push({ taxInvoice: false });

  if (filters.approval) {
    const full: Prisma.ExpenseWhereInput = {
      AND: slotIds.map((slotId) => ({ approvals: { some: { slotId, approved: true } } })),
    };
    if (filters.approval === "PENDING") and.push({ approvals: { none: { approved: true } } });
    if (filters.approval === "PARTLY") and.push(APPROVED_WHERE, { NOT: slotIds.length ? full : { id: "__never__" } });
    if (filters.approval === "FULL") and.push(slotIds.length ? full : { id: "__never__" });
  }
  return { AND: and };
}

export type MoneyTotals = { count: number; paid: number; received: number; left: number };

async function totalsFor(where: Prisma.ExpenseWhereInput): Promise<MoneyTotals> {
  const agg = await db.expense.aggregate({
    where,
    _sum: { amountPaid: true, amountReceived: true },
    _count: { _all: true },
  });
  const paid = roundMoney(Number(agg._sum.amountPaid ?? 0));
  const received = roundMoney(Number(agg._sum.amountReceived ?? 0));
  return { count: agg._count._all, paid, received, left: leftToReimburse(paid, received) };
}

export async function getEntryDesk(user: Pick<CurrentUser, "id" | "role">, filters: EntryDeskFilters) {
  const scope = siteExpenseScope(user);
  const slots = await getActiveSlots();
  const where = buildEntryDeskWhere(scope, user.id, filters, slots.map((s) => s.id));

  const [rows, totals] = await Promise.all([
    db.expense.findMany({
      where,
      select: ROW_SELECT,
      orderBy: [{ enteredAt: "desc" }, { id: "desc" }],
      skip: (filters.page - 1) * ENTRY_DESK_PAGE_SIZE,
      take: ENTRY_DESK_PAGE_SIZE,
    }),
    totalsFor(where),
  ]);
  return {
    rows: rows.map(toRow),
    totals,
    slots,
    pageCount: Math.max(1, Math.ceil(totals.count / ENTRY_DESK_PAGE_SIZE)),
  };
}

/** One site's ledger: header totals (all rows) + a page of rows. Null when the site doesn't exist. */
export async function getSiteLedger(user: Pick<CurrentUser, "id" | "role">, siteId: string, page: number) {
  const site = await db.site.findUnique({ where: { id: siteId }, select: { id: true, name: true, isActive: true } });
  if (!site) return null;
  const scope = siteExpenseScope(user);
  const where: Prisma.ExpenseWhereInput = { AND: [baseWhere(scope, user.id), { siteId }] };
  const slots = await getActiveSlots();
  const [rows, totals] = await Promise.all([
    db.expense.findMany({
      where,
      select: ROW_SELECT,
      orderBy: [{ enteredAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * ENTRY_DESK_PAGE_SIZE,
      take: ENTRY_DESK_PAGE_SIZE,
    }),
    totalsFor(where),
  ]);
  return {
    site,
    rows: rows.map(toRow),
    totals,
    slots,
    pageCount: Math.max(1, Math.ceil(totals.count / ENTRY_DESK_PAGE_SIZE)),
  };
}

export type SiteSummary = {
  id: string;
  name: string;
  count: number;
  paid: number;
  received: number;
  left: number;
  lastEntryAt: string | null;
  silentDays: number | null;
};

/** Sites page: one line per usable site, totals from one grouped query. */
export async function getSitesOverview(user: Pick<CurrentUser, "id" | "role">): Promise<SiteSummary[]> {
  const scope = siteExpenseScope(user);
  const [sites, groups] = await Promise.all([
    getVisibleSites(user),
    db.expense.groupBy({
      by: ["siteId"],
      where: baseWhere(scope, user.id),
      _sum: { amountPaid: true, amountReceived: true },
      _count: { _all: true },
      _max: { enteredAt: true },
    }),
  ]);
  const bySite = new Map(groups.map((g) => [g.siteId, g]));
  return sites.map((s) => {
    const g = bySite.get(s.id);
    const paid = roundMoney(Number(g?._sum.amountPaid ?? 0));
    const received = roundMoney(Number(g?._sum.amountReceived ?? 0));
    const last = g?._max.enteredAt ?? null;
    return {
      id: s.id,
      name: s.name,
      count: g?._count._all ?? 0,
      paid,
      received,
      left: leftToReimburse(paid, received),
      lastEntryAt: last ? last.toISOString() : null,
      silentDays: daysSince(last),
    };
  });
}

// ---------------------------------------------------------------------------
// Phase 3: site budget (handoff section 8). Actuals = APPROVED entries only.
// ---------------------------------------------------------------------------
export const APPROVED_BILLS_LIMIT = 100;

export type ApprovedBill = {
  id: string;
  expenseDate: string;
  category: string;
  particulars: string;
  vendorBillDetails: string | null;
  amount: number;
  approvedBy: string[];
  approvedAt: string | null;
  firstBillFileId: string | null;
};

/** Everything the Budget tab shows. Null when the site doesn't exist. */
export async function getSiteBudget(siteId: string) {
  const site = await db.site.findUnique({ where: { id: siteId }, select: { id: true, name: true } });
  if (!site) return null;

  const approvedWhere: Prisma.ExpenseWhereInput = { siteId, deletedAt: null, ...APPROVED_WHERE };

  const [info, categories, lines, grouped, billCount, bills, contractAgg, contractPaidAgg] = await Promise.all([
    db.siteBudgetInfo.findUnique({ where: { siteId } }),
    db.expenseCategory.findMany({
      select: { id: true, mainGroup: true, name: true, isActive: true, formGroup: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    }),
    db.siteBudgetLine.findMany({ where: { siteId }, select: { categoryId: true, expectedAmount: true } }),
    db.expense.groupBy({
      by: ["budgetCategoryId", "categoryId"],
      where: approvedWhere,
      _sum: { amountPaid: true },
      _count: { _all: true },
    }),
    db.expense.count({ where: approvedWhere }),
    db.expense.findMany({
      where: approvedWhere,
      select: {
        id: true,
        expenseDate: true,
        particulars: true,
        vendorBillDetails: true,
        amountPaid: true,
        category: { select: { name: true } },
        budgetCategory: { select: { name: true } },
        files: { where: { kind: "BILL" }, select: { id: true }, orderBy: { uploadedAt: "asc" }, take: 1 },
        approvals: { where: { approved: true }, select: { at: true, by: { select: { name: true } } }, orderBy: { at: "asc" } },
      },
      orderBy: [{ expenseDate: "desc" }, { enteredAt: "desc" }],
      take: APPROVED_BILLS_LIMIT,
    }),
    db.contract.aggregate({ where: { siteId }, _sum: { agreedPrice: true } }),
    db.expense.aggregate({ where: { deletedAt: null, contract: { siteId } }, _sum: { amountPaid: true } }),
  ]);

  // "Others" spends have no category: they roll up under the seeded catch-all.
  const fallbackId = categories.find((c) => c.mainGroup === OTHER_GROUP_NAME)?.id ?? null;
  const actuals: BudgetActual[] = grouped.map((g) => ({
    categoryId: effectiveCategoryId(g, fallbackId),
    amount: Number(g._sum.amountPaid ?? 0),
    count: g._count._all,
  }));
  const expected = new Map(lines.map((l) => [l.categoryId, Number(l.expectedAmount)]));
  const { groups, totals } = buildBudget({ categories, expected, actuals });

  const areaSqft = info?.areaSqft ? Number(info.areaSqft) : null;
  const contracts = contractSummary({
    committed: Number(contractAgg._sum.agreedPrice ?? 0),
    paid: Number(contractPaidAgg._sum.amountPaid ?? 0),
    expectedTotal: totals.expected,
  });

  const billRows: ApprovedBill[] = bills.map((b) => ({
    id: b.id,
    expenseDate: dbDateToIso(b.expenseDate),
    category: b.budgetCategory?.name ?? b.category?.name ?? "Other / Uncategorized",
    particulars: b.particulars,
    vendorBillDetails: b.vendorBillDetails,
    amount: Number(b.amountPaid),
    approvedBy: [...new Set(b.approvals.map((a) => a.by?.name).filter((n): n is string => !!n))],
    approvedAt: b.approvals[0]?.at.toISOString() ?? null,
    firstBillFileId: b.files[0]?.id ?? null,
  }));

  return {
    site,
    info: {
      projectName: info?.projectName ?? null,
      startDate: info?.startDate ? dbDateToIso(info.startDate) : null,
      endDate: info?.endDate ? dbDateToIso(info.endDate) : null,
      location: info?.location ?? null,
      managerName: info?.managerName ?? null,
      areaSqft,
    },
    groups,
    totals,
    summary: {
      totalExpense: totals.actual,
      expected: totals.expected,
      costPerSqft: costPerSqft(totals.actual, areaSqft),
      contractsCommitted: contracts.committed,
      paidOnContracts: contracts.paid,
      contractBalance: contracts.balance,
      uncommitted: contracts.uncommitted,
    },
    bills: billRows,
    billCount,
    billsTotal: sumMoney(billRows.map((b) => b.amount)),
    categoryGroups: [...new Set(categories.map((c) => c.mainGroup))],
  };
}
