import "server-only";

import type { Actor } from "./access";
import { num, type Tx } from "./db-read";
import { dateFromKey, isValidDateKey } from "./dates";
import { godownEntryDraft, godownEntryPatch, stockFigures, stockOutValue, validateStockOut } from "./godown-calc";
import { round2, toPaise } from "./money";
import { fail, writeLog, txn } from "./service-core";
import { insertEntry } from "./service-entries";
import { FALLBACK_CATEGORY } from "./categories-seed";

async function fallbackCategory(tx: Tx) {
  const c = await tx.siteExpCategory.findFirst({ where: { isFallback: true } });
  return { id: c?.id ?? null, text: c?.name ?? FALLBACK_CATEGORY };
}

async function itemFigures(tx: Tx, itemId: string) {
  const item = await tx.siteExpStockItem.findUnique({ where: { id: itemId } });
  if (!item) fail("Item nahi mila.");
  const [ins, outs] = await Promise.all([tx.siteExpStockIn.findMany({ where: { itemId } }), tx.siteExpStockOut.findMany({ where: { itemId } })]);
  return {
    item,
    figures: stockFigures(
      ins.map((i) => ({ qty: num(i.qty), amount: num(i.amount) })),
      outs.map((o) => ({ qty: num(o.qty) })),
      num(item.minStock)
    ),
  };
}

/** Lock the item row so two stock movements on the same item are applied one after another. */
async function lockItem(tx: Tx, itemId: string) {
  await tx.$queryRaw`SELECT id FROM "SiteExpStockItem" WHERE id = ${itemId} FOR UPDATE`;
}

/** After the average rate may have changed: re-value every stock-out entry of the item. Approvals / token untouched. */
async function revalueItem(tx: Tx, itemId: string, actor: Actor) {
  const { item, figures } = await itemFigures(tx, itemId);
  const outs = await tx.siteExpStockOut.findMany({ where: { itemId, entryId: { not: null } }, include: { entry: true } });
  for (const o of outs) {
    if (!o.entry || o.entry.deletedAt) continue;
    const value = stockOutValue(num(o.qty), figures.avgRate);
    if (toPaise(value) === toPaise(num(o.entry.amountPaid))) continue;
    const patch = godownEntryPatch({ siteId: o.siteId, date: o.date.toISOString().slice(0, 10), item: item.name, qty: num(o.qty), unit: item.unit, remark: o.remark, value });
    await tx.siteExpEntry.update({ where: { id: o.entry.id }, data: { amountPaid: patch.amountPaid, amountReceived: patch.amountReceived } });
    await writeLog(tx, { actor, entityType: "Entry", entityId: o.entry.id, entryId: o.entry.id, action: "UPDATE", oldValue: { amountPaid: num(o.entry.amountPaid) }, newValue: { amountPaid: patch.amountPaid, via: "stock in re-value" } });
  }
}

export async function createStockItem(input: { name: string; unit: string; minStock: number }, actor: Actor) {
  const name = input.name.trim().replace(/\s+/g, " ");
  if (!name) fail("Item ka naam likho.");
  if (!input.unit.trim()) fail("Unit chuno.");
  if (input.minStock < 0) fail("Min stock negative nahi ho sakta.");
  return txn(async (tx) => {
    const dupe = await tx.siteExpStockItem.findFirst({ where: { name: { equals: name, mode: "insensitive" } } });
    if (dupe) fail("Is naam ka item pehle se hai.");
    const row = await tx.siteExpStockItem.create({ data: { name, unit: input.unit.trim(), minStock: input.minStock } });
    await writeLog(tx, { actor, entityType: "StockItem", entityId: row.id, action: "CREATE", newValue: { name } });
    return row.id;
  });
}

export async function updateStockItem(id: string, input: { unit: string; minStock: number }, actor: Actor) {
  if (input.minStock < 0) fail("Min stock negative nahi ho sakta.");
  await txn(async (tx) => {
    await lockItem(tx, id);
    const cur = await tx.siteExpStockItem.findUnique({ where: { id } });
    if (!cur) fail("Item nahi mila.");
    await tx.siteExpStockItem.update({ where: { id }, data: { unit: input.unit.trim() || cur.unit, minStock: input.minStock } });
    await revalueItem(tx, id, actor); // unit text is part of the entry particulars
    await writeLog(tx, { actor, entityType: "StockItem", entityId: id, action: "UPDATE", oldValue: { unit: cur.unit, minStock: num(cur.minStock) }, newValue: input });
  });
}

type InInput = { itemId: string; date: string; qty: number; amount: number; vendor: string | null; note: string | null };

function checkIn(i: InInput) {
  if (!isValidDateKey(i.date)) fail("Sahi date chuno.");
  if (!(i.qty > 0)) fail("Qty 0 se zyada likho.");
  if (!(i.amount >= 0)) fail("Amount negative nahi ho sakta.");
}

export async function createStockIn(input: InInput, actor: Actor) {
  checkIn(input);
  return txn(async (tx) => {
    await lockItem(tx, input.itemId);
    await itemFigures(tx, input.itemId);
    const row = await tx.siteExpStockIn.create({
      data: { itemId: input.itemId, date: dateFromKey(input.date), qty: input.qty, amount: round2(input.amount), vendor: input.vendor?.trim() || null, note: input.note?.trim() || null, enteredByName: actor.name },
    });
    await revalueItem(tx, input.itemId, actor);
    await writeLog(tx, { actor, entityType: "StockIn", entityId: row.id, action: "CREATE", newValue: { itemId: input.itemId, qty: input.qty, amount: input.amount } });
    return row.id;
  });
}

/** A stock-in change must never leave stock-outs with no rate (value 0). */
async function assertRateStillExists(tx: Tx, itemId: string) {
  const { figures } = await itemFigures(tx, itemId);
  const outs = await tx.siteExpStockOut.count({ where: { itemId } });
  if (outs > 0 && !(figures.avgRate > 0)) fail("Is change ke baad item ka rate 0 ho jayega aur Stock Out bacha hai - pehle Stock Out hatao.");
}

export async function updateStockIn(id: string, input: Omit<InInput, "itemId">, actor: Actor) {
  return txn(async (tx) => {
    const cur = await tx.siteExpStockIn.findUnique({ where: { id } });
    if (!cur) fail("Stock IN nahi mila.");
    checkIn({ ...input, itemId: cur.itemId });
    await lockItem(tx, cur.itemId);
    await tx.siteExpStockIn.update({ where: { id }, data: { date: dateFromKey(input.date), qty: input.qty, amount: round2(input.amount), vendor: input.vendor?.trim() || null, note: input.note?.trim() || null } });
    await assertRateStillExists(tx, cur.itemId);
    await revalueItem(tx, cur.itemId, actor);
    await writeLog(tx, { actor, entityType: "StockIn", entityId: id, action: "UPDATE", oldValue: { qty: num(cur.qty), amount: num(cur.amount) }, newValue: { qty: input.qty, amount: input.amount } });
  });
}

export async function deleteStockIn(id: string, actor: Actor) {
  await txn(async (tx) => {
    const cur = await tx.siteExpStockIn.findUnique({ where: { id } });
    if (!cur) fail("Stock IN nahi mila.");
    await lockItem(tx, cur.itemId);
    await tx.siteExpStockIn.delete({ where: { id } });
    await assertRateStillExists(tx, cur.itemId);
    await revalueItem(tx, cur.itemId, actor);
    await writeLog(tx, { actor, entityType: "StockIn", entityId: id, action: "DELETE", oldValue: { qty: num(cur.qty), amount: num(cur.amount) } });
  });
}

type OutInput = { itemId: string; date: string; qty: number; siteId: string; takenBy: string; remark: string | null };

async function valueFor(tx: Tx, itemId: string, qty: number) {
  const { item, figures } = await itemFigures(tx, itemId);
  const value = stockOutValue(qty, figures.avgRate);
  const err = validateStockOut(qty, value);
  if (err) fail(err);
  return { item, value };
}

export async function createStockOut(input: OutInput, actor: Actor) {
  if (!isValidDateKey(input.date)) fail("Sahi date chuno.");
  if (!input.takenBy.trim()) fail("Kisne liya - naam likho.");
  return txn(async (tx) => {
    await lockItem(tx, input.itemId);
    const site = await tx.siteExpSite.findUnique({ where: { id: input.siteId } });
    if (!site) fail("Site nahi mili.");
    const { item, value } = await valueFor(tx, input.itemId, input.qty);
    const entry = await insertEntry(
      tx,
      godownEntryDraft({ siteId: input.siteId, date: input.date, item: item.name, qty: input.qty, unit: item.unit, remark: input.remark, value, takenBy: input.takenBy, fallbackCategory: await fallbackCategory(tx) }),
      actor.name,
      { actorId: actor.id }
    );
    const row = await tx.siteExpStockOut.create({
      data: { itemId: input.itemId, date: dateFromKey(input.date), qty: input.qty, siteId: input.siteId, takenBy: input.takenBy.trim(), remark: input.remark?.trim() || null, entryId: entry.id, enteredByName: actor.name },
    });
    await writeLog(tx, { actor, entityType: "StockOut", entityId: row.id, entryId: entry.id, action: "CREATE", newValue: { itemId: input.itemId, qty: input.qty, siteId: input.siteId, value } });
    return { id: row.id, entryId: entry.id };
  });
}

/** Edit moves / re-values the SAME entry (approvals and token are left alone). */
export async function updateStockOut(id: string, input: Omit<OutInput, "itemId">, actor: Actor) {
  if (!isValidDateKey(input.date)) fail("Sahi date chuno.");
  if (!input.takenBy.trim()) fail("Kisne liya - naam likho.");
  await txn(async (tx) => {
    const cur = await tx.siteExpStockOut.findUnique({ where: { id } });
    if (!cur) fail("Stock OUT nahi mila.");
    await lockItem(tx, cur.itemId);
    const site = await tx.siteExpSite.findUnique({ where: { id: input.siteId } });
    if (!site) fail("Site nahi mili.");
    // value of the edited qty against the stock as it would be after the edit
    const { item, figures } = await itemFigures(tx, cur.itemId);
    const value = stockOutValue(input.qty, figures.avgRate);
    const err = validateStockOut(input.qty, value);
    if (err) fail(err);
    await tx.siteExpStockOut.update({
      where: { id },
      data: { date: dateFromKey(input.date), qty: input.qty, siteId: input.siteId, takenBy: input.takenBy.trim(), remark: input.remark?.trim() || null },
    });
    if (cur.entryId) {
      const patch = godownEntryPatch({ siteId: input.siteId, date: input.date, item: item.name, qty: input.qty, unit: item.unit, remark: input.remark, value });
      await tx.siteExpEntry.update({
        where: { id: cur.entryId },
        data: { siteId: patch.siteId, date: dateFromKey(patch.date), particulars: patch.particulars, amountPaid: patch.amountPaid, amountReceived: patch.amountReceived, filledBy: `Godown - ${input.takenBy.trim()}` },
      });
    }
    await writeLog(tx, { actor, entityType: "StockOut", entityId: id, entryId: cur.entryId, action: "UPDATE", oldValue: { qty: num(cur.qty), siteId: cur.siteId }, newValue: { qty: input.qty, siteId: input.siteId, value } });
  });
}

export async function deleteStockOut(id: string, actor: Actor) {
  await txn(async (tx) => {
    const cur = await tx.siteExpStockOut.findUnique({ where: { id } });
    if (!cur) fail("Stock OUT nahi mila.");
    await lockItem(tx, cur.itemId);
    if (cur.entryId) {
      await tx.siteExpEntry.update({ where: { id: cur.entryId }, data: { deletedAt: new Date(), deletedByName: actor.name } });
      await writeLog(tx, { actor, entityType: "Entry", entityId: cur.entryId, entryId: cur.entryId, action: "DELETE", oldValue: { via: "stock out deleted" } });
    }
    await tx.siteExpStockOut.delete({ where: { id } });
    await writeLog(tx, { actor, entityType: "StockOut", entityId: id, entryId: cur.entryId, action: "DELETE", oldValue: { qty: num(cur.qty), siteId: cur.siteId } });
  });
}
