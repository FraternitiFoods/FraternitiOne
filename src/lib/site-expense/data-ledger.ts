import "server-only";

import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { dateFromKey, isValidDateKey, keyFromDbDate } from "./dates";
import { entryWithTicks, num, toEntryLite } from "./db-read";
import { fromPaise, toPaise } from "./money";
import type { EntryView } from "./views";

export const PAGE_SIZE = 50;

export type EntryFilters = {
  siteId?: string;
  status?: "pending" | "approved" | "all";
  from?: string;
  to?: string;
  categoryId?: string;
  q?: string;
  page?: number;
  /** Only entries without a tax invoice (Yes = false). */
  noTax?: boolean;
};

export function buildEntryWhere(f: EntryFilters): Prisma.SiteExpEntryWhereInput {
  const where: Prisma.SiteExpEntryWhereInput = { deletedAt: null };
  if (f.siteId) where.siteId = f.siteId;
  if (f.status === "pending") where.approvals = { none: {} };
  if (f.status === "approved") where.approvals = { some: {} };
  if (f.categoryId) where.categoryId = f.categoryId;
  if (f.noTax) where.taxInvoice = false;
  const date: Prisma.DateTimeFilter = {};
  if (f.from && isValidDateKey(f.from)) date.gte = dateFromKey(f.from);
  if (f.to && isValidDateKey(f.to)) date.lte = dateFromKey(f.to);
  if (date.gte || date.lte) where.date = date;
  const q = f.q?.trim();
  if (q) {
    where.OR = [
      { particulars: { contains: q, mode: "insensitive" } },
      { filledBy: { contains: q, mode: "insensitive" } },
      { vendorText: { contains: q, mode: "insensitive" } },
      { categoryText: { contains: q, mode: "insensitive" } },
    ];
  }
  return where;
}

const viewInclude = {
  ...entryWithTicks,
  site: { select: { name: true } },
  contract: { select: { label: true } },
  proofs: { where: { removedAt: null }, orderBy: { uploadedAt: "asc" as const }, select: { id: true, fileName: true } },
  stockOut: { select: { id: true } },
} satisfies Prisma.SiteExpEntryInclude;

type ViewRow = Prisma.SiteExpEntryGetPayload<{ include: typeof viewInclude }>;

export function toEntryView(r: ViewRow): EntryView {
  const lite = toEntryLite(r);
  return {
    ...lite,
    ticks: [...lite.ticks],
    siteName: r.site?.name ?? (r.isAdvance ? "Contractor advance (Multiple)" : "-"),
    details: r.details,
    vendorText: r.vendorText,
    photoLinks: r.photoLinks,
    billReceived: r.billReceived,
    filedPrinted: r.filedPrinted,
    trackingId: r.trackingId,
    contractLabel: r.contract?.label ?? null,
    proofs: r.proofs,
    fromGodown: r.source === "GODOWN" || r.stockOut !== null,
  };
}

/** Newest first, 50 per page, with totals of the WHOLE filtered set (all entries, approved or not). */
export async function listEntries(f: EntryFilters) {
  const where = buildEntryWhere(f);
  const page = Math.max(1, Math.floor(f.page ?? 1));
  const [rows, count, sums] = await Promise.all([
    db.siteExpEntry.findMany({ where, include: viewInclude, orderBy: [{ date: "desc" }, { createdAt: "desc" }], skip: (page - 1) * PAGE_SIZE, take: PAGE_SIZE }),
    db.siteExpEntry.count({ where }),
    db.siteExpEntry.aggregate({ where: { ...where, isAdvance: false }, _sum: { amountPaid: true, amountReceived: true } }),
  ]);
  const paid = num(sums._sum.amountPaid);
  const received = num(sums._sum.amountReceived);
  return {
    rows: rows.map(toEntryView),
    count,
    page,
    pageCount: Math.max(1, Math.ceil(count / PAGE_SIZE)),
    paid,
    received,
    left: fromPaise(toPaise(paid) - toPaise(received)),
  };
}

export async function getEntryView(id: string): Promise<EntryView | null> {
  const r = await db.siteExpEntry.findFirst({ where: { id, deletedAt: null }, include: viewInclude });
  return r ? toEntryView(r) : null;
}

export { keyFromDbDate };
