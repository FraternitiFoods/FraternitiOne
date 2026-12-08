import "server-only";

import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { dbDateToIso } from "@/lib/site-expense-calc";
import { contractProgress, type ContractStatus } from "@/lib/site-expense-contract-calc";

/**
 * Contract reads (handoff section 10). A contract's Paid to date is never
 * stored: it is the sum of the Amount Paid of the (not deleted) expenses
 * tagged to it, read from the Expense table every time, so the Contracts page,
 * the site's Contracts tab and the Budget tab always agree.
 */

export type ContractRow = {
  id: string;
  code: string;
  date: string;
  siteId: string;
  siteName: string;
  contractorName: string;
  scope: string;
  agreedPrice: number;
  paid: number;
  balance: number;
  pct: number;
  status: ContractStatus;
  overpaid: boolean;
  entries: number;
  hasLetter: boolean;
  letterName: string | null;
  enteredBy: string | null;
};

const CONTRACT_SELECT = {
  id: true,
  code: true,
  date: true,
  siteId: true,
  site: { select: { name: true } },
  contractorName: true,
  scope: true,
  agreedPrice: true,
  signedLetterKey: true,
  signedLetterName: true,
  enteredBy: { select: { name: true } },
} satisfies Prisma.ContractSelect;

type ContractRecord = Prisma.ContractGetPayload<{ select: typeof CONTRACT_SELECT }>;

/** Paid + entry count per contract id, from the Expense table. */
async function paidByContract(ids: readonly string[]): Promise<Map<string, { paid: number; entries: number }>> {
  if (ids.length === 0) return new Map();
  const groups = await db.expense.groupBy({
    by: ["contractId"],
    where: { deletedAt: null, contractId: { in: [...ids] } },
    _sum: { amountPaid: true },
    _count: { _all: true },
  });
  return new Map(groups.map((g) => [g.contractId as string, { paid: Number(g._sum.amountPaid ?? 0), entries: g._count._all }]));
}

function toRow(c: ContractRecord, paidInfo: { paid: number; entries: number } | undefined): ContractRow {
  const price = Number(c.agreedPrice);
  const p = contractProgress(price, paidInfo?.paid ?? 0);
  return {
    id: c.id,
    code: c.code,
    date: dbDateToIso(c.date),
    siteId: c.siteId,
    siteName: c.site.name,
    contractorName: c.contractorName,
    scope: c.scope,
    agreedPrice: price,
    paid: p.paid,
    balance: p.balance,
    pct: p.pct,
    status: p.status,
    overpaid: p.overpaid,
    entries: paidInfo?.entries ?? 0,
    hasLetter: !!c.signedLetterKey,
    letterName: c.signedLetterName,
    enteredBy: c.enteredBy?.name ?? null,
  };
}

/** The contracts list: newest id first, optionally one site and / or one status. */
export async function getContracts(filter: { siteId?: string | null; status?: ContractStatus | null } = {}): Promise<ContractRow[]> {
  const contracts = await db.contract.findMany({
    where: filter.siteId ? { siteId: filter.siteId } : {},
    select: CONTRACT_SELECT,
    orderBy: [{ date: "desc" }, { createdAt: "desc" }],
  });
  const paid = await paidByContract(contracts.map((c) => c.id));
  const rows = contracts.map((c) => toRow(c, paid.get(c.id)));
  return filter.status ? rows.filter((r) => r.status === filter.status) : rows;
}

export type TaggedExpense = {
  id: string;
  expenseDate: string;
  particulars: string;
  filledBy: string;
  amountPaid: number;
  ticks: number;
  source: "FORM" | "MANUAL" | "STOCK_OUT";
};

/** One contract with the entries that are tagged to it. Null when it doesn't exist. */
export async function getContractDetail(id: string): Promise<{ contract: ContractRow; expenses: TaggedExpense[] } | null> {
  const c = await db.contract.findUnique({ where: { id }, select: CONTRACT_SELECT });
  if (!c) return null;
  const [paid, expenses] = await Promise.all([
    paidByContract([id]),
    db.expense.findMany({
      where: { contractId: id, deletedAt: null },
      select: {
        id: true,
        expenseDate: true,
        particulars: true,
        filledBy: true,
        amountPaid: true,
        source: true,
        approvals: { where: { approved: true }, select: { slotId: true } },
      },
      orderBy: [{ expenseDate: "desc" }, { enteredAt: "desc" }],
    }),
  ]);
  return {
    contract: toRow(c, paid.get(id)),
    expenses: expenses.map((e) => ({
      id: e.id,
      expenseDate: dbDateToIso(e.expenseDate),
      particulars: e.particulars,
      filledBy: e.filledBy,
      amountPaid: Number(e.amountPaid),
      ticks: e.approvals.length,
      source: e.source,
    })),
  };
}

export type ContractChoice = { value: string; label: string };

/** For the "Contractor" dropdown on an entry: the contracts of each given site. */
export async function getContractChoicesBySite(siteIds: readonly string[]): Promise<Record<string, ContractChoice[]>> {
  const unique = [...new Set(siteIds)];
  if (unique.length === 0) return {};
  const contracts = await db.contract.findMany({
    where: { siteId: { in: unique } },
    select: { id: true, code: true, siteId: true, contractorName: true },
    orderBy: { code: "asc" },
  });
  const out: Record<string, ContractChoice[]> = {};
  for (const c of contracts) {
    (out[c.siteId] ??= []).push({ value: c.id, label: `${c.code} · ${c.contractorName}` });
  }
  return out;
}

/** Number of (not deleted) entries tagged to a contract; a contract with any can't be deleted. */
export async function countTaggedExpenses(contractId: string): Promise<number> {
  return db.expense.count({ where: { contractId, deletedAt: null } });
}
