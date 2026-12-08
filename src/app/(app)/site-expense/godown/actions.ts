"use server";

import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { writeAuditEvent } from "@/lib/audit";
import { canEditSiteExpenseGodown } from "@/lib/permissions";
import { parseStockInForm, parseStockItemForm, parseStockOutForm } from "@/lib/site-expense-godown-input";
import * as godown from "@/lib/site-expense-godown-service";

export type GodownActionState = { error?: string; success?: boolean; message?: string } | undefined;

const NO_PERMISSION = "You don't have permission to do this.";

function refresh() {
  revalidatePath("/site-expense", "layout");
}

function isUniqueViolation(err: unknown): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002";
}

/** The service throws GodownError for anything a person can fix ("only 35 Nos in the godown"); show that, rethrow the rest. */
async function guarded<T extends object>(run: () => Promise<T>): Promise<T | { error: string }> {
  try {
    return await run();
  } catch (err) {
    if (err instanceof godown.GodownError) return { error: err.message };
    throw err;
  }
}

// ------------------------------------------------------------- stock items ----

export async function saveStockItem(itemId: string | null, _prev: GodownActionState, formData: FormData): Promise<GodownActionState> {
  const user = await requireUser();
  if (!canEditSiteExpenseGodown(user)) return { error: NO_PERMISSION };

  const parsed = parseStockItemForm(Object.fromEntries(formData.entries()));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  const data = parsed.data;

  try {
    if (itemId === null) {
      await db.$transaction(async (tx) => {
        const created = await tx.stockItem.create({ data, select: { id: true } });
        await writeAuditEvent(tx, { actor: user, entityType: "StockItem", entityId: created.id, action: "CREATE", newValue: data, reference: `Stock item "${data.name}"` });
      });
    } else {
      const existing = await db.stockItem.findUnique({ where: { id: itemId } });
      if (!existing) return { error: "Item not found." };
      await db.$transaction(async (tx) => {
        await tx.stockItem.update({ where: { id: itemId }, data });
        await writeAuditEvent(tx, {
          actor: user,
          entityType: "StockItem",
          entityId: itemId,
          action: "UPDATE",
          oldValue: { name: existing.name, unit: existing.unit, minStock: Number(existing.minStock), isActive: existing.isActive },
          newValue: data,
          reference: `Stock item "${data.name}"`,
        });
      });
    }
  } catch (err) {
    if (isUniqueViolation(err)) return { error: "An item with this name already exists." };
    throw err;
  }
  refresh();
  return { success: true };
}

// ---------------------------------------------------------------- stock in ----

export async function saveStockIn(stockInId: string | null, _prev: GodownActionState, formData: FormData): Promise<GodownActionState> {
  const user = await requireUser();
  if (!canEditSiteExpenseGodown(user)) return { error: NO_PERMISSION };

  const parsed = parseStockInForm(Object.fromEntries(formData.entries()));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input." };

  return guarded(async () => {
    await godown.saveStockIn(user, stockInId, parsed.data);
    refresh();
    return { success: true };
  });
}

export async function deleteStockIn(stockInId: string): Promise<{ error?: string; success?: boolean }> {
  const user = await requireUser();
  if (!canEditSiteExpenseGodown(user)) return { error: NO_PERMISSION };

  return guarded(async () => {
    await godown.deleteStockIn(user, stockInId);
    refresh();
    return { success: true };
  });
}

// --------------------------------------------------------------- stock out ----

/** Sends stock to a site AND books the matching entry in that site's ledger (quantity x average rate). Blocked above the stock in hand. */
export async function createStockOut(_prev: GodownActionState, formData: FormData): Promise<GodownActionState> {
  const user = await requireUser();
  if (!canEditSiteExpenseGodown(user)) return { error: NO_PERMISSION };

  const parsed = parseStockOutForm(Object.fromEntries(formData.entries()));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input." };

  const site = await db.site.findFirst({ where: { id: parsed.data.siteId, isActive: true }, select: { name: true } });
  if (!site) return { error: "Choose an active site." };

  return guarded(async () => {
    await godown.createStockOut(user, parsed.data, site.name);
    refresh();
    return { success: true };
  });
}

/** Edits a Stock Out; its entry in the site's ledger follows (and its approvals are cleared if the amount or site changed). */
export async function updateStockOut(stockOutId: string, _prev: GodownActionState, formData: FormData): Promise<GodownActionState> {
  const user = await requireUser();
  if (!canEditSiteExpenseGodown(user)) return { error: NO_PERMISSION };

  const parsed = parseStockOutForm(Object.fromEntries(formData.entries()));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input." };

  const site = await db.site.findFirst({ where: { id: parsed.data.siteId, isActive: true }, select: { name: true } });
  if (!site) return { error: "Choose an active site." };

  return guarded(async () => {
    // The item of an existing stock out never changes, so it is not passed on.
    const { date, qty, siteId, challanOrReceiver, remark } = parsed.data;
    const result = await godown.updateStockOut(user, stockOutId, { date, qty, siteId, challanOrReceiver, remark }, site.name);
    refresh();
    return {
      success: true,
      message: result.approvalsCleared > 0 ? "Saved. The amount changed, so the approvals on its entry were cleared." : undefined,
    };
  });
}

/** Deletes a Stock Out and removes its entry from the site's ledger. */
export async function deleteStockOut(stockOutId: string): Promise<{ error?: string; success?: boolean }> {
  const user = await requireUser();
  if (!canEditSiteExpenseGodown(user)) return { error: NO_PERMISSION };

  return guarded(async () => {
    await godown.deleteStockOut(user, stockOutId);
    refresh();
    return { success: true };
  });
}
