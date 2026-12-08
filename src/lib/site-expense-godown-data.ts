import "server-only";

import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { dbDateToIso } from "@/lib/site-expense-calc";
import { ENTRY_DESK_PAGE_SIZE } from "@/lib/site-expense-input";
import { lineValue, stockLevel, valueOfSent, type StockLevel } from "@/lib/site-expense-godown-calc";

/**
 * Godown reads (handoff section 11). Stock on hand, average rate and value are
 * never stored: they come from the Stock In / Stock Out rows every time.
 */

type LevelClient = Pick<Prisma.TransactionClient, "stockIn" | "stockOut">;

/** Level of one item, using the given client so it can run inside a transaction. */
export async function levelsForItem(client: LevelClient, itemId: string, minStock: number): Promise<StockLevel> {
  const [ins, out] = await Promise.all([
    client.stockIn.findMany({ where: { itemId }, select: { qty: true, rate: true } }),
    client.stockOut.aggregate({ where: { itemId }, _sum: { qty: true } }),
  ]);
  return stockLevel({
    ins: ins.map((i) => ({ qty: Number(i.qty), rate: Number(i.rate) })),
    totalOut: Number(out._sum.qty ?? 0),
    minStock,
  });
}

export type ItemLevel = StockLevel & {
  id: string;
  name: string;
  unit: string;
  minStock: number;
  isActive: boolean;
};

/** Every stock item with its computed level, by name. */
export async function getItemLevels(): Promise<ItemLevel[]> {
  const [items, ins, outs] = await Promise.all([
    db.stockItem.findMany({ orderBy: { name: "asc" } }),
    db.stockIn.findMany({ select: { itemId: true, qty: true, rate: true } }),
    db.stockOut.groupBy({ by: ["itemId"], _sum: { qty: true } }),
  ]);
  const insBy = new Map<string, { qty: number; rate: number }[]>();
  for (const i of ins) insBy.set(i.itemId, [...(insBy.get(i.itemId) ?? []), { qty: Number(i.qty), rate: Number(i.rate) }]);
  const outBy = new Map(outs.map((o) => [o.itemId, Number(o._sum.qty ?? 0)]));
  return items.map((it) => ({
    id: it.id,
    name: it.name,
    unit: it.unit,
    minStock: Number(it.minStock),
    isActive: it.isActive,
    ...stockLevel({ ins: insBy.get(it.id) ?? [], totalOut: outBy.get(it.id) ?? 0, minStock: Number(it.minStock) }),
  }));
}

/** Top-of-page numbers: total stock value and the items below their minimum (inactive items don't alert). */
export function summarizeStock(levels: readonly ItemLevel[]) {
  const low = levels.filter((l) => l.isActive && l.status === "LOW");
  const totalValue = levels.reduce((n, l) => n + Math.round(l.stockValue * 100), 0) / 100;
  return { totalValue, low, itemCount: levels.length };
}

export type StockInRow = {
  id: string;
  date: string;
  itemId: string;
  itemName: string;
  unit: string;
  qty: number;
  rate: number;
  amount: number;
  vendor: string | null;
  billNo: string | null;
  enteredBy: string | null;
  remark: string | null;
};

export type StockOutRow = {
  id: string;
  date: string;
  itemId: string;
  itemName: string;
  unit: string;
  qty: number;
  siteId: string;
  siteName: string;
  rate: number;
  value: number;
  sentBy: string | null;
  challanOrReceiver: string | null;
  remark: string | null;
  expenseId: string | null;
};

export async function getStockIns(page: number) {
  const [rows, total] = await Promise.all([
    db.stockIn.findMany({
      select: {
        id: true,
        date: true,
        itemId: true,
        item: { select: { name: true, unit: true } },
        qty: true,
        rate: true,
        vendor: true,
        billNo: true,
        enteredBy: { select: { name: true } },
        remark: true,
      },
      orderBy: [{ date: "desc" }, { createdAt: "desc" }],
      skip: (page - 1) * ENTRY_DESK_PAGE_SIZE,
      take: ENTRY_DESK_PAGE_SIZE,
    }),
    db.stockIn.count(),
  ]);
  const out: StockInRow[] = rows.map((r) => ({
    id: r.id,
    date: dbDateToIso(r.date),
    itemId: r.itemId,
    itemName: r.item.name,
    unit: r.item.unit,
    qty: Number(r.qty),
    rate: Number(r.rate),
    amount: lineValue(Number(r.qty), Number(r.rate)),
    vendor: r.vendor,
    billNo: r.billNo,
    enteredBy: r.enteredBy?.name ?? null,
    remark: r.remark,
  }));
  return { rows: out, pageCount: Math.max(1, Math.ceil(total / ENTRY_DESK_PAGE_SIZE)) };
}

const OUT_SELECT = {
  id: true,
  date: true,
  itemId: true,
  item: { select: { name: true, unit: true } },
  qty: true,
  siteId: true,
  site: { select: { name: true } },
  rate: true,
  sentBy: { select: { name: true } },
  challanOrReceiver: true,
  remark: true,
  expenseId: true,
} satisfies Prisma.StockOutSelect;

function toOutRow(r: Prisma.StockOutGetPayload<{ select: typeof OUT_SELECT }>): StockOutRow {
  return {
    id: r.id,
    date: dbDateToIso(r.date),
    itemId: r.itemId,
    itemName: r.item.name,
    unit: r.item.unit,
    qty: Number(r.qty),
    siteId: r.siteId,
    siteName: r.site.name,
    rate: Number(r.rate),
    value: lineValue(Number(r.qty), Number(r.rate)),
    sentBy: r.sentBy?.name ?? null,
    challanOrReceiver: r.challanOrReceiver,
    remark: r.remark,
    expenseId: r.expenseId,
  };
}

export async function getStockOuts(page: number, siteId: string | null = null) {
  const where: Prisma.StockOutWhereInput = siteId ? { siteId } : {};
  const [rows, total] = await Promise.all([
    db.stockOut.findMany({
      where,
      select: OUT_SELECT,
      orderBy: [{ date: "desc" }, { createdAt: "desc" }],
      skip: (page - 1) * ENTRY_DESK_PAGE_SIZE,
      take: ENTRY_DESK_PAGE_SIZE,
    }),
    db.stockOut.count({ where }),
  ]);
  return { rows: rows.map(toOutRow), pageCount: Math.max(1, Math.ceil(total / ENTRY_DESK_PAGE_SIZE)) };
}

export type SiteStockSummary = { siteId: string; siteName: string; times: number; value: number };

/** "Site-wise stock": total sent per site (times sent, value). */
export async function getSiteWiseStock(): Promise<SiteStockSummary[]> {
  const outs = await db.stockOut.findMany({ select: { siteId: true, itemId: true, qty: true, rate: true, site: { select: { name: true } } } });
  const bySite = new Map<string, { name: string; rows: { siteId: string; itemId: string; qty: number; rate: number }[] }>();
  for (const o of outs) {
    const entry = bySite.get(o.siteId) ?? { name: o.site.name, rows: [] };
    entry.rows.push({ siteId: o.siteId, itemId: o.itemId, qty: Number(o.qty), rate: Number(o.rate) });
    bySite.set(o.siteId, entry);
  }
  return [...bySite.entries()]
    .map(([siteId, e]) => ({ siteId, siteName: e.name, times: e.rows.length, value: valueOfSent(e.rows) }))
    .sort((a, b) => b.value - a.value || a.siteName.localeCompare(b.siteName));
}

export type SiteStockItem = { itemId: string; itemName: string; unit: string; qty: number; value: number };

/** One site's stock: item-wise quantity and value, plus its totals and latest Stock Outs. Null when the site doesn't exist. */
export async function getSiteStock(siteId: string) {
  const site = await db.site.findUnique({ where: { id: siteId }, select: { id: true, name: true } });
  if (!site) return null;
  const outs = await db.stockOut.findMany({ where: { siteId }, select: OUT_SELECT, orderBy: [{ date: "desc" }, { createdAt: "desc" }] });
  const rows = outs.map(toOutRow);
  const byItem = new Map<string, { itemName: string; unit: string; qty: number[]; rows: { siteId: string; itemId: string; qty: number; rate: number }[] }>();
  for (const r of rows) {
    const e = byItem.get(r.itemId) ?? { itemName: r.itemName, unit: r.unit, qty: [], rows: [] };
    e.qty.push(Math.round(r.qty * 100));
    e.rows.push({ siteId, itemId: r.itemId, qty: r.qty, rate: r.rate });
    byItem.set(r.itemId, e);
  }
  const items: SiteStockItem[] = [...byItem.entries()]
    .map(([itemId, e]) => ({ itemId, itemName: e.itemName, unit: e.unit, qty: e.qty.reduce((n, q) => n + q, 0) / 100, value: valueOfSent(e.rows) }))
    .sort((a, b) => b.value - a.value || a.itemName.localeCompare(b.itemName));
  return {
    site,
    times: rows.length,
    value: valueOfSent(rows.map((r) => ({ siteId, itemId: r.itemId, qty: r.qty, rate: r.rate }))),
    items,
    recent: rows.slice(0, 50),
  };
}
