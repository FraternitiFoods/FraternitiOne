import { compareCategories } from "./category-order";
import "server-only";

import { db } from "@/lib/db";
import { advanceBalance, masterContractFigures, siteContractFigures, type AdvanceMoveLite, type ContractLite } from "./contract-calc";
import { keyFromDbDate } from "./dates";
import { entryWithTicks, num, toContractLite, toEntryLite } from "./db-read";
import { purchasePayable } from "./purchase-calc";
import { isApproved } from "./entry-rules";

export type ContractRow = {
  id: string;
  code: string;
  date: string;
  siteId: string | null;
  siteName: string;
  contractor: string;
  label: string;
  scope: string | null;
  price: number;
  letterName: string | null;
  letterLink: string | null;
  hasLetter: boolean;
  enteredBy: string;
  paid: number;
  balance: number;
  percent: number | null;
  status: string;
  payable: number;
  advanceBalance: number | null;
};

export async function getContractsPage() {
  const [contracts, entries, moves, sites, cats, purchases] = await Promise.all([
    db.siteExpContract.findMany({ where: { deletedAt: null }, orderBy: { code: "asc" }, include: { site: { select: { name: true } } } }),
    db.siteExpEntry.findMany({ where: { deletedAt: null, contractId: { not: null } }, include: entryWithTicks }),
    db.siteExpAdvanceMove.findMany(),
    db.siteExpSite.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
    db.siteExpCategory.findMany({ orderBy: [{ groupName: "asc" }, { sortOrder: "asc" }], select: { id: true, name: true, groupName: true, sortOrder: true } }),
    db.siteExpPurchase.findMany({ orderBy: { ref: "desc" }, take: 200, include: { site: { select: { name: true } }, entry: { include: entryWithTicks } } }),
  ]);
  cats.sort(compareCategories);
  const lite: ContractLite[] = contracts.map(toContractLite);
  const entryLites = entries.map(toEntryLite);
  const moveLites: AdvanceMoveLite[] = moves.map((m) => ({ masterContractId: m.masterContractId, entryId: m.entryId, amount: num(m.amount) }));

  const rows: ContractRow[] = contracts.map((c, i) => {
    const l = lite[i];
    const master = c.siteId === null;
    const f = master ? masterContractFigures(l, lite, entryLites, moveLites) : siteContractFigures(l, entryLites);
    return {
      id: c.id, code: c.code, date: keyFromDbDate(c.date), siteId: c.siteId, siteName: c.site?.name ?? "Multiple", contractor: c.contractor, label: c.label,
      scope: c.scope, price: l.price, letterName: c.letterName, letterLink: c.letterLink, hasLetter: !!c.letterKey, enteredBy: c.enteredByName,
      paid: f.paid, balance: f.balance, percent: f.percent, status: f.status, payable: f.payable,
      advanceBalance: master ? advanceBalance(l, entryLites, moveLites) : null,
    };
  });

  const purchaseRows = purchases.map((p) => {
    const e = p.entry && !p.entry.deletedAt ? toEntryLite(p.entry) : null;
    return {
      id: p.id, ref: p.ref, date: keyFromDbDate(p.date), siteName: p.site.name, item: p.item, category: p.categoryText, total: num(p.total),
      paidBy: p.paidBy, covered: p.covered, contract: contracts.find((c) => c.id === p.contractId)?.label ?? null,
      charge: e ? e.amountPaid : 0,
      settled: e ? (e.amountReceived ?? 0) : num(p.settled),
      tokenPaid: e ? e.tokenPaid : 0,
      payable: e ? purchasePayable(e) : 0,
      approval: p.covered ? "Charge nahi (covered)" : !e ? "Entry hat gayi" : isApproved(e.ticks) ? `Approved (${e.ticks.length}/3)` : "Pending",
      deleted: !p.covered && !e,
    };
  });

  return {
    sites,
    categories: cats,
    contracts: rows,
    siteContracts: rows.filter((r) => r.siteId !== null),
    masters: rows.filter((r) => r.siteId === null),
    purchases: purchaseRows,
  };
}
export type ContractsPageData = Awaited<ReturnType<typeof getContractsPage>>;

/** Site page: that site's contractors with letter link, agreed and paid. */
export async function getSiteContracts(siteId: string) {
  const data = await getContractsPage();
  return data.contracts.filter((c) => c.siteId === siteId);
}
