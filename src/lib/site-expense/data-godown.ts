import "server-only";

import { db } from "@/lib/db";
import { keyFromDbDate } from "./dates";
import { num } from "./db-read";
import { stockFigures, STOCK_STATUS_TEXT } from "./godown-calc";

export async function getGodownPage() {
  const [items, ins, outs, sites] = await Promise.all([
    db.siteExpStockItem.findMany({ orderBy: { name: "asc" } }),
    db.siteExpStockIn.findMany({ orderBy: [{ date: "desc" }, { createdAt: "desc" }], take: 200, include: { item: { select: { name: true, unit: true } } } }),
    db.siteExpStockOut.findMany({ orderBy: [{ date: "desc" }, { createdAt: "desc" }], take: 200, include: { item: { select: { name: true, unit: true } }, site: { select: { name: true } }, entry: { select: { amountPaid: true, deletedAt: true } } } }),
    db.siteExpSite.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);
  const allIns = await db.siteExpStockIn.groupBy({ by: ["itemId"], _sum: { qty: true, amount: true } });
  const allOuts = await db.siteExpStockOut.groupBy({ by: ["itemId"], _sum: { qty: true } });
  const rows = items.map((it) => {
    const i = allIns.find((x) => x.itemId === it.id);
    const o = allOuts.find((x) => x.itemId === it.id);
    const f = stockFigures([{ qty: num(i?._sum.qty), amount: num(i?._sum.amount) }], [{ qty: num(o?._sum.qty) }], num(it.minStock));
    return { id: it.id, name: it.name, unit: it.unit, minStock: num(it.minStock), ...f, value: Math.round(f.onHand * f.avgRate * 100) / 100, statusText: STOCK_STATUS_TEXT[f.status] };
  });
  return {
    items: rows,
    sites,
    lowCount: rows.filter((r) => r.status !== "OK").length,
    ins: ins.map((i) => ({ id: i.id, itemId: i.itemId, item: i.item.name, unit: i.item.unit, date: keyFromDbDate(i.date), qty: num(i.qty), amount: num(i.amount), vendor: i.vendor, note: i.note })),
    outs: outs.map((o) => ({ id: o.id, itemId: o.itemId, item: o.item.name, unit: o.item.unit, date: keyFromDbDate(o.date), qty: num(o.qty), siteId: o.siteId, siteName: o.site.name, takenBy: o.takenBy, remark: o.remark, value: o.entry && !o.entry.deletedAt ? num(o.entry.amountPaid) : 0 })),
  };
}
export type GodownPageData = Awaited<ReturnType<typeof getGodownPage>>;
