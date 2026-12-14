import { compareCategories } from "./category-order";
import "server-only";

import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import type { ContractLite } from "./contract-calc";
import { keyFromDbDate } from "./dates";
import type { EntryLite } from "./types";

export type Tx = Prisma.TransactionClient;

/** Prisma Decimal | number | null -> number (rupees / qty). */
export function num(v: { toString(): string } | number | null | undefined): number {
  if (v === null || v === undefined) return 0;
  return typeof v === "number" ? v : Number(v.toString());
}

export const entryWithTicks = { approvals: true } satisfies Prisma.SiteExpEntryInclude;
export type EntryRow = Prisma.SiteExpEntryGetPayload<{ include: typeof entryWithTicks }>;

export function toEntryLite(r: EntryRow): EntryLite {
  return {
    id: r.id,
    siteId: r.siteId,
    isAdvance: r.isAdvance,
    date: keyFromDbDate(r.date),
    particulars: r.particulars,
    amountPaid: num(r.amountPaid),
    amountReceived: r.amountReceived === null ? null : num(r.amountReceived),
    categoryId: r.categoryId,
    categoryText: r.categoryText,
    source: r.source,
    payer: r.payer,
    mode: r.mode,
    filledBy: r.filledBy,
    taxInvoice: r.taxInvoice,
    payType: r.payType,
    tokenDate: r.tokenDate ? keyFromDbDate(r.tokenDate) : null,
    tokenSection: r.tokenSection,
    tokenPaid: num(r.tokenPaid),
    contractId: r.contractId,
    purchaseRef: r.purchaseRef,
    ticks: r.approvals.map((a) => ({ slot: a.slot, byName: a.byName, at: a.at.toISOString() })),
    createdAt: r.createdAt.toISOString(),
    deleted: r.deletedAt !== null,
  };
}

export function toContractLite(c: {
  id: string;
  code: string;
  siteId: string | null;
  contractor: string;
  label: string;
  price: { toString(): string };
  deletedAt: Date | null;
}): ContractLite {
  return {
    id: c.id,
    code: c.code,
    siteId: c.siteId,
    contractor: c.contractor,
    label: c.label,
    price: num(c.price),
    deleted: c.deletedAt !== null,
  };
}

export async function listSites() {
  return db.siteExpSite.findMany({ orderBy: { name: "asc" } });
}

export async function listCategories() {
  return (await db.siteExpCategory.findMany()).sort(compareCategories);
}

export async function loadEntryLites(where: Prisma.SiteExpEntryWhereInput): Promise<EntryLite[]> {
  const rows = await db.siteExpEntry.findMany({ where, include: entryWithTicks });
  return rows.map(toEntryLite);
}
