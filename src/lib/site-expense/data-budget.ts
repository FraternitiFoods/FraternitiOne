import { compareCategories } from "./category-order";
import "server-only";

import { db } from "@/lib/db";
import { buildSiteBudget, budgetEntries, contractBlock } from "./budget-calc";
import { keyFromDbDate } from "./dates";
import { entryWithTicks, num, toEntryLite } from "./db-read";
import { getContractsPage } from "./data-contracts";

export async function getBudgetPage(siteId: string) {
  const [site, info, expectedRows, cats, entries, contracts] = await Promise.all([
    db.siteExpSite.findUnique({ where: { id: siteId } }),
    db.siteExpBudgetInfo.findUnique({ where: { siteId } }),
    db.siteExpExpectedBudget.findMany({ where: { siteId } }),
    db.siteExpCategory.findMany({ orderBy: [{ groupName: "asc" }, { sortOrder: "asc" }] }),
    db.siteExpEntry.findMany({ where: { siteId, deletedAt: null, isAdvance: false, approvals: { some: {} } }, include: { ...entryWithTicks, proofs: false }, orderBy: [{ date: "asc" }, { createdAt: "asc" }] }),
    getContractsPage(),
  ]);
  if (!site) return null;
  cats.sort(compareCategories);
  const expected: Record<string, number> = Object.fromEntries(expectedRows.map((e) => [e.categoryId, num(e.amount)]));
  const lites = entries.map(toEntryLite);
  const budget = buildSiteBudget({
    siteId,
    entries: lites,
    categories: cats.map((c) => ({ id: c.id, groupName: c.groupName, name: c.name, sortOrder: c.sortOrder })),
    expected,
    areaSqft: info?.areaSqft ? num(info.areaSqft) : null,
  });
  const mine = contracts.contracts.filter((c) => c.siteId === siteId);
  const block = contractBlock({ expected: budget.expected, contracts: mine.map((c) => ({ price: c.price, paid: c.paid })) });
  const approvedBills = budgetEntries(lites, siteId).map((e) => {
    const row = entries.find((x) => x.id === e.id)!;
    const last = row.approvals.slice().sort((a, b) => b.at.getTime() - a.at.getTime())[0];
    return {
      id: e.id, date: e.date, category: e.categoryText, particulars: e.particulars,
      vendor: [row.vendorText, row.details].filter(Boolean).join(" | "), amount: e.amountPaid,
      approvedBy: [...new Set(row.approvals.map((a) => a.byName))].join(", "), approvedAt: last ? last.at.toISOString() : "", photo: row.photoLinks[0] ?? null,
    };
  });
  return {
    site: { id: site.id, name: site.name },
    info: {
      projectName: info?.projectName ?? site.name,
      startDate: info?.startDate ? keyFromDbDate(info.startDate) : "",
      endDate: info?.endDate ? keyFromDbDate(info.endDate) : "",
      location: info?.location ?? "",
      manager: info?.manager ?? "",
      areaSqft: info?.areaSqft ? num(info.areaSqft) : null,
    },
    budget,
    contractBlock: block,
    contracts: mine,
    approvedBills,
    expected,
  };
}
export type BudgetPageData = NonNullable<Awaited<ReturnType<typeof getBudgetPage>>>;
