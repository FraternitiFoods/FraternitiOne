import "server-only";

import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { writeAuditEvent } from "@/lib/audit";
import type { CurrentUser } from "@/lib/session";
import { dbDateToIso, isoToDbDate, receivedFor } from "@/lib/site-expense-calc";
import { availableToSend, checkStockInChange, checkStockOut, lineValue } from "@/lib/site-expense-godown-calc";
import { levelsForItem } from "@/lib/site-expense-godown-data";

/**
 * The transactional core of the Godown (handoff section 11), kept apart from
 * the Server Actions so it can be exercised against a real database without a
 * login. Every function runs in ONE transaction and locks the item first, so
 * two people can never send out more stock than the godown holds. A Stock Out
 * and the expense it books in the site's ledger are created, edited and
 * deleted together.
 */

/** Thrown inside a transaction to roll it back with a message the person can read. */
export class GodownError extends Error {}

export const GODOWN_TX_OPTIONS = { timeout: 30_000, maxWait: 10_000 } as const;

/**
 * Row lock on the item until the transaction ends. Without it, two Stock Outs
 * at the same moment could both pass the "is there enough" check and then both
 * write.
 */
export async function lockItem(tx: Prisma.TransactionClient, itemId: string): Promise<void> {
  await tx.$queryRaw`SELECT "id" FROM "StockItem" WHERE "id" = ${itemId} FOR UPDATE`;
}

/** What the linked entry in the site's ledger looks like for a Stock Out. */
export function expenseFieldsFor(params: { itemName: string; unit: string; qty: number; value: number; challan: string | null; remark: string | null }) {
  return {
    particulars: `Godown: ${params.itemName} x ${params.qty} ${params.unit}`,
    details: [params.challan, params.remark].filter(Boolean).join(" · ") || null,
    amountPaid: params.value,
    // The company's own stock, not a supervisor's pocket money: nobody is owed (same rule as any non-supervisor payer).
    amountReceived: receivedFor({ payer: "OFFICE", amountPaid: params.value }),
  };
}

export type StockOutInput = {
  date: string;
  itemId: string;
  qty: number;
  siteId: string;
  challanOrReceiver: string | null;
  remark: string | null;
};

export type StockInInput = {
  date: string;
  itemId: string;
  qty: number;
  rate: number;
  vendor: string | null;
  billNo: string | null;
  remark: string | null;
};

/** Creates a Stock Out AND its expense in the site's ledger: amount = quantity x the item's average rate right now. */
export async function createStockOut(user: CurrentUser, data: StockOutInput, siteName: string) {
  return db.$transaction(async (tx) => {
    const item = await tx.stockItem.findUnique({ where: { id: data.itemId }, select: { name: true, unit: true, minStock: true, isActive: true } });
    if (!item || !item.isActive) throw new GodownError("Choose an active item.");
    await lockItem(tx, data.itemId);
    const level = await levelsForItem(tx, data.itemId, Number(item.minStock));
    const problem = checkStockOut(availableToSend({ totalIn: level.totalIn, totalOut: level.totalOut }), data.qty, item.unit);
    if (problem) throw new GodownError(problem);
    if (!(level.avgRate > 0)) throw new GodownError("This item has no rate yet. Record a Stock In first.");

    const rate = level.avgRate;
    const value = lineValue(data.qty, rate);
    const expense = await tx.expense.create({
      data: {
        siteId: data.siteId,
        expenseDate: isoToDbDate(data.date),
        filledBy: user.name,
        createdByUserId: user.id,
        formGroup: "NONE",
        ...expenseFieldsFor({ itemName: item.name, unit: item.unit, qty: data.qty, value, challan: data.challanOrReceiver, remark: data.remark }),
        payer: "OFFICE",
        modeOfPayment: "OTHER",
        taxInvoice: false,
        source: "STOCK_OUT",
      },
      select: { id: true },
    });
    const out = await tx.stockOut.create({
      data: {
        date: isoToDbDate(data.date),
        itemId: data.itemId,
        qty: data.qty,
        siteId: data.siteId,
        rate,
        sentById: user.id,
        challanOrReceiver: data.challanOrReceiver,
        remark: data.remark,
        expenseId: expense.id,
      },
      select: { id: true },
    });
    await writeAuditEvent(tx, {
      actor: user,
      entityType: "StockOut",
      entityId: out.id,
      action: "CREATE",
      newValue: { item: item.name, qty: data.qty, site: siteName, rate, value, date: data.date, expenseId: expense.id },
      reference: `Stock out ${data.qty} ${item.unit} of "${item.name}" to "${siteName}"`,
    });
    await writeAuditEvent(tx, {
      actor: user,
      entityType: "Expense",
      entityId: expense.id,
      action: "CREATE",
      newValue: { source: "STOCK_OUT", stockOutId: out.id, amountPaid: value, siteId: data.siteId },
      reference: `Created by stock out of "${item.name}" to "${siteName}"`,
    });
    return { stockOutId: out.id, expenseId: expense.id, rate, value };
  }, GODOWN_TX_OPTIONS);
}

/**
 * Edits a Stock Out (date, quantity, site, challan, remark; the item and the
 * rate it was sent at stay). The linked expense follows in the same
 * transaction. If the amount or the site changed, ticks already given on that
 * expense are cleared, because what was approved is no longer what is booked.
 */
export async function updateStockOut(user: CurrentUser, stockOutId: string, data: Omit<StockOutInput, "itemId">, siteName: string) {
  return db.$transaction(async (tx) => {
    const existing = await tx.stockOut.findUnique({
      where: { id: stockOutId },
      select: {
        itemId: true,
        qty: true,
        rate: true,
        siteId: true,
        date: true,
        item: { select: { name: true, unit: true, minStock: true } },
        expense: { select: { id: true, deletedAt: true, amountPaid: true, siteId: true } },
      },
    });
    if (!existing) throw new GodownError("That Stock Out no longer exists.");
    await lockItem(tx, existing.itemId);
    const level = await levelsForItem(tx, existing.itemId, Number(existing.item.minStock));
    const problem = checkStockOut(
      availableToSend({ totalIn: level.totalIn, totalOut: level.totalOut, excludeOutQty: Number(existing.qty) }),
      data.qty,
      existing.item.unit
    );
    if (problem) throw new GodownError(problem);

    const rate = Number(existing.rate);
    const value = lineValue(data.qty, rate);
    const fields = expenseFieldsFor({ itemName: existing.item.name, unit: existing.item.unit, qty: data.qty, value, challan: data.challanOrReceiver, remark: data.remark });

    await tx.stockOut.update({
      where: { id: stockOutId },
      data: { date: isoToDbDate(data.date), qty: data.qty, siteId: data.siteId, challanOrReceiver: data.challanOrReceiver, remark: data.remark },
    });

    let approvalsCleared = 0;
    const live = existing.expense && !existing.expense.deletedAt ? existing.expense : null;
    if (live) {
      const moved = live.siteId !== data.siteId || Math.round(Number(live.amountPaid) * 100) !== Math.round(value * 100);
      await tx.expense.update({ where: { id: live.id }, data: { siteId: data.siteId, expenseDate: isoToDbDate(data.date), ...fields } });
      if (moved) approvalsCleared = (await tx.expenseApproval.deleteMany({ where: { expenseId: live.id } })).count;
    } else {
      // The link was lost somehow: book a fresh entry so the site's ledger is right again.
      const expense = await tx.expense.create({
        data: {
          siteId: data.siteId,
          expenseDate: isoToDbDate(data.date),
          filledBy: user.name,
          createdByUserId: user.id,
          formGroup: "NONE",
          ...fields,
          payer: "OFFICE",
          modeOfPayment: "OTHER",
          taxInvoice: false,
          source: "STOCK_OUT",
        },
        select: { id: true },
      });
      await tx.stockOut.update({ where: { id: stockOutId }, data: { expenseId: expense.id } });
    }

    await writeAuditEvent(tx, {
      actor: user,
      entityType: "StockOut",
      entityId: stockOutId,
      action: "UPDATE",
      oldValue: { qty: Number(existing.qty), siteId: existing.siteId, date: dbDateToIso(existing.date) },
      newValue: { qty: data.qty, siteId: data.siteId, site: siteName, date: data.date, value, approvalsCleared },
      reference: `Stock out of "${existing.item.name}" to "${siteName}"`,
    });
    return { approvalsCleared, value };
  }, GODOWN_TX_OPTIONS);
}

/** Deletes a Stock Out and removes its expense from the site's ledger, totals and budget (soft delete, like any deleted entry). */
export async function deleteStockOut(user: CurrentUser, stockOutId: string): Promise<void> {
  await db.$transaction(async (tx) => {
    const existing = await tx.stockOut.findUnique({
      where: { id: stockOutId },
      select: { itemId: true, qty: true, rate: true, expenseId: true, item: { select: { name: true } }, site: { select: { name: true } } },
    });
    if (!existing) return;
    await lockItem(tx, existing.itemId);
    await tx.stockOut.delete({ where: { id: stockOutId } });
    if (existing.expenseId) {
      const res = await tx.expense.updateMany({ where: { id: existing.expenseId, deletedAt: null }, data: { deletedAt: new Date(), deletedById: user.id } });
      if (res.count > 0) {
        await writeAuditEvent(tx, {
          actor: user,
          entityType: "Expense",
          entityId: existing.expenseId,
          action: "DELETE",
          oldValue: { source: "STOCK_OUT", amountPaid: lineValue(Number(existing.qty), Number(existing.rate)) },
          reference: `Removed with its stock out of "${existing.item.name}" to "${existing.site.name}"`,
        });
      }
    }
    await writeAuditEvent(tx, {
      actor: user,
      entityType: "StockOut",
      entityId: stockOutId,
      action: "DELETE",
      oldValue: { item: existing.item.name, qty: Number(existing.qty), rate: Number(existing.rate), site: existing.site.name },
      reference: `Stock out of "${existing.item.name}" to "${existing.site.name}"`,
    });
  }, GODOWN_TX_OPTIONS);
}

/** Adds (stockInId = null) or edits a Stock In. An edit can't drop the stock in below what has already gone out. */
export async function saveStockIn(user: CurrentUser, stockInId: string | null, data: StockInInput): Promise<{ id: string }> {
  return db.$transaction(async (tx) => {
    if (stockInId === null) {
      const item = await tx.stockItem.findUnique({ where: { id: data.itemId }, select: { name: true, isActive: true } });
      if (!item || !item.isActive) throw new GodownError("Choose an active item.");
      const created = await tx.stockIn.create({
        data: {
          date: isoToDbDate(data.date),
          itemId: data.itemId,
          qty: data.qty,
          rate: data.rate,
          vendor: data.vendor,
          billNo: data.billNo,
          remark: data.remark,
          enteredById: user.id,
        },
        select: { id: true },
      });
      await writeAuditEvent(tx, {
        actor: user,
        entityType: "StockIn",
        entityId: created.id,
        action: "CREATE",
        newValue: { item: item.name, ...data, amount: lineValue(data.qty, data.rate) },
        reference: `Stock in ${data.qty} x "${item.name}"`,
      });
      return created;
    }

    const existing = await tx.stockIn.findUnique({
      where: { id: stockInId },
      select: { itemId: true, qty: true, rate: true, item: { select: { name: true, unit: true, minStock: true } } },
    });
    if (!existing) throw new GodownError("That Stock In no longer exists.");
    await lockItem(tx, existing.itemId);
    const level = await levelsForItem(tx, existing.itemId, Number(existing.item.minStock));
    const problem = checkStockInChange({ totalIn: level.totalIn, totalOut: level.totalOut, removeQty: Number(existing.qty), addQty: data.qty, unit: existing.item.unit });
    if (problem) throw new GodownError(problem);
    await tx.stockIn.update({
      where: { id: stockInId },
      data: { date: isoToDbDate(data.date), qty: data.qty, rate: data.rate, vendor: data.vendor, billNo: data.billNo, remark: data.remark },
    });
    await writeAuditEvent(tx, {
      actor: user,
      entityType: "StockIn",
      entityId: stockInId,
      action: "UPDATE",
      oldValue: { qty: Number(existing.qty), rate: Number(existing.rate) },
      newValue: { qty: data.qty, rate: data.rate, vendor: data.vendor, billNo: data.billNo, date: data.date },
      reference: `Stock in "${existing.item.name}"`,
    });
    return { id: stockInId };
  }, GODOWN_TX_OPTIONS);
}

export async function deleteStockIn(user: CurrentUser, stockInId: string): Promise<void> {
  await db.$transaction(async (tx) => {
    const existing = await tx.stockIn.findUnique({
      where: { id: stockInId },
      select: { itemId: true, qty: true, rate: true, date: true, item: { select: { name: true, unit: true, minStock: true } } },
    });
    if (!existing) return;
    await lockItem(tx, existing.itemId);
    const level = await levelsForItem(tx, existing.itemId, Number(existing.item.minStock));
    const problem = checkStockInChange({ totalIn: level.totalIn, totalOut: level.totalOut, removeQty: Number(existing.qty), addQty: 0, unit: existing.item.unit });
    if (problem) throw new GodownError(problem);
    await tx.stockIn.delete({ where: { id: stockInId } });
    await writeAuditEvent(tx, {
      actor: user,
      entityType: "StockIn",
      entityId: stockInId,
      action: "DELETE",
      oldValue: { item: existing.item.name, qty: Number(existing.qty), rate: Number(existing.rate), date: dbDateToIso(existing.date) },
      reference: `Stock in ${Number(existing.qty)} x "${existing.item.name}"`,
    });
  }, GODOWN_TX_OPTIONS);
}
