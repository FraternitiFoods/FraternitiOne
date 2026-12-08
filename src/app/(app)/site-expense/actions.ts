"use server";

import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { writeAuditEvent } from "@/lib/audit";
import {
  canAdminSiteExpense,
  canApproveSiteExpense,
  canManageSiteExpenseAccounts,
  canSubmitSiteExpense,
  siteExpenseScope,
} from "@/lib/permissions";
import { parseAccountingForm, parseExpenseForm } from "@/lib/site-expense-input";
import { canSeeExpense, canTickSlot, isoToDbDate, receivedFor, receivedIsEditable, roundMoney } from "@/lib/site-expense-calc";
import { billKeyBelongsTo } from "@/lib/site-expense-files-rules";
import { verifyExpenseObject } from "@/lib/site-expense-storage";
import { canUseSite } from "@/lib/site-expense-data";

export type ExpenseActionState = { error?: string; success?: boolean; expenseId?: string } | undefined;

const NO_PERMISSION = "You don't have permission to do this.";

/** Every Site Expense page reads these rows, so refresh the whole module. */
function refreshModule() {
  revalidatePath("/site-expense", "layout");
}

function isUniqueViolation(err: unknown): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002";
}

/** Handoff section 6: create the expense, status pending, Received auto-set unless the Site Supervisor paid. */
export async function submitExpense(_prev: ExpenseActionState, formData: FormData): Promise<ExpenseActionState> {
  const user = await requireUser();
  if (!canSubmitSiteExpense(user)) return { error: NO_PERMISSION };

  const parsed = parseExpenseForm(Object.fromEntries(formData.entries()));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  const input = parsed.data;

  if (!(await canUseSite(user, input.siteId))) return { error: "You can't add expenses to that site." };

  const [category, payer, mode] = await Promise.all([
    input.categoryId
      ? db.expenseCategory.findUnique({ where: { id: input.categoryId }, select: { name: true, formGroup: true, isActive: true } })
      : Promise.resolve(null),
    db.expenseOption.findFirst({ where: { kind: "PAYER", value: input.payer, isActive: true }, select: { id: true } }),
    db.expenseOption.findFirst({ where: { kind: "MODE", value: input.modeOfPayment, isActive: true }, select: { id: true } }),
  ]);
  if (input.categoryId && (!category || !category.isActive || category.formGroup !== input.formGroup)) {
    return { error: "That item isn't available for this kind of spend. Please choose again." };
  }
  if (!payer) return { error: "Choose who paid." };
  if (!mode) return { error: "Choose the mode of payment." };

  // Photos were uploaded straight to storage; make sure each one is really there, is ours, and is used once.
  const keys = input.files.map((f) => f.storageKey);
  if (new Set(keys).size !== keys.length) return { error: "The same photo was added twice." };
  if (!input.files.every((f) => billKeyBelongsTo(f.storageKey, user.id))) {
    return { error: "One of the photos wasn't uploaded by you. Please add it again." };
  }
  const present = await Promise.all(
    input.files.map((f) => verifyExpenseObject({ key: f.storageKey, expectedSize: f.size }))
  );
  if (present.some((ok) => !ok)) {
    return { error: "A photo didn't finish uploading. Remove it and add it again." };
  }

  const particulars = category ? category.name : (input.customCategoryName as string);
  const amountReceived = receivedFor({ payer: input.payer, amountPaid: input.amountPaid });

  try {
    const created = await db.$transaction(async (tx) => {
      const expense = await tx.expense.create({
        data: {
          siteId: input.siteId,
          expenseDate: isoToDbDate(input.expenseDate),
          filledBy: input.filledBy,
          createdByUserId: user.id,
          formGroup: input.formGroup,
          categoryId: input.categoryId,
          customCategoryName: input.customCategoryName,
          travelRoute: input.travelRoute,
          particulars,
          details: input.details,
          vendorBillDetails: input.vendorBillDetails,
          payer: input.payer,
          modeOfPayment: input.modeOfPayment,
          amountPaid: input.amountPaid,
          amountReceived,
          taxInvoice: input.taxInvoice,
          source: "FORM",
          files: {
            create: input.files.map((f) => ({
              kind: "BILL" as const,
              storageKey: f.storageKey,
              fileName: f.fileName,
              mimeType: f.mimeType,
              sizeBytes: f.size,
              uploadedById: user.id,
            })),
          },
        },
        select: { id: true, site: { select: { name: true } } },
      });
      await writeAuditEvent(tx, {
        actor: user,
        entityType: "Expense",
        entityId: expense.id,
        action: "CREATE",
        newValue: {
          siteId: input.siteId,
          expenseDate: input.expenseDate,
          particulars,
          payer: input.payer,
          modeOfPayment: input.modeOfPayment,
          amountPaid: input.amountPaid,
          amountReceived,
          taxInvoice: input.taxInvoice,
          billFiles: input.files.length,
        },
        reference: `${particulars} at "${expense.site.name}"`,
      });
      return expense;
    });
    refreshModule();
    return { success: true, expenseId: created.id };
  } catch (err) {
    // A photo key can be attached once: a double-tap on Submit lands here instead of making a duplicate.
    if (isUniqueViolation(err)) return { error: "This expense was already submitted. Check the Entry Desk." };
    throw err;
  }
}

/** Tick / untick one approver slot. Only the user linked to that slot may do it (handoff sections 4 and 7). */
export async function setExpenseApproval(
  expenseId: string,
  slotId: string,
  approved: boolean
): Promise<{ error?: string; success?: boolean }> {
  const user = await requireUser();
  if (!canApproveSiteExpense(user)) return { error: NO_PERMISSION };

  const [expense, slot] = await Promise.all([
    db.expense.findFirst({
      where: { id: expenseId, deletedAt: null },
      select: { id: true, createdByUserId: true, particulars: true, site: { select: { name: true } } },
    }),
    db.approverSlot.findUnique({ where: { id: slotId }, select: { id: true, label: true, userId: true, isActive: true } }),
  ]);
  if (!expense || !canSeeExpense(siteExpenseScope(user), user.id, expense.createdByUserId)) {
    return { error: "Expense not found." };
  }
  if (!slot || !canTickSlot({ slotUserId: slot.userId, slotActive: slot.isActive, userId: user.id })) {
    return { error: "You can only tick your own approval." };
  }

  await db.$transaction(async (tx) => {
    const existing = await tx.expenseApproval.findUnique({
      where: { expenseId_slotId: { expenseId, slotId } },
      select: { approved: true },
    });
    if ((existing?.approved ?? false) === approved) return; // already in that state: nothing to log
    await tx.expenseApproval.upsert({
      where: { expenseId_slotId: { expenseId, slotId } },
      create: { expenseId, slotId, approved, byId: user.id },
      update: { approved, byId: user.id, at: new Date() },
    });
    await writeAuditEvent(tx, {
      actor: user,
      entityType: "ExpenseApproval",
      entityId: expenseId,
      action: existing ? "UPDATE" : "CREATE",
      oldValue: { slot: slot.label, approved: existing?.approved ?? false },
      newValue: { slot: slot.label, approved },
      reference: `${approved ? "Ticked" : "Unticked"} "${slot.label}" on ${expense.particulars} at "${expense.site.name}"`,
    });
  });

  refreshModule();
  return { success: true };
}

/** Accounts' fields on one entry: Received (Site Supervisor payer only), final category, Pay Type, token date + section. */
export async function updateExpenseAccounting(
  expenseId: string,
  _prev: ExpenseActionState,
  formData: FormData
): Promise<ExpenseActionState> {
  const user = await requireUser();
  if (!canManageSiteExpenseAccounts(user)) return { error: NO_PERMISSION };

  const expense = await db.expense.findFirst({
    where: { id: expenseId, deletedAt: null },
    select: {
      id: true,
      createdByUserId: true,
      payer: true,
      amountPaid: true,
      amountReceived: true,
      budgetCategoryId: true,
      payType: true,
      tokenDate: true,
      tokenSection: true,
      contractId: true,
      siteId: true,
      particulars: true,
      site: { select: { name: true } },
    },
  });
  if (!expense || !canSeeExpense(siteExpenseScope(user), user.id, expense.createdByUserId)) {
    return { error: "Expense not found." };
  }

  const parsed = parseAccountingForm(Object.fromEntries(formData.entries()));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  const input = parsed.data;

  const paid = Number(expense.amountPaid);
  let received = Number(expense.amountReceived);
  if (receivedIsEditable(expense.payer)) {
    received = roundMoney(input.amountReceived ?? 0);
    if (received > paid) return { error: "Received can't be more than the amount paid." };
  } else {
    // Office / KM Sir / Franchise paid: nobody is owed, Received is always = Paid.
    received = receivedFor({ payer: expense.payer, amountPaid: paid });
  }

  if (input.budgetCategoryId && input.budgetCategoryId !== expense.budgetCategoryId) {
    const cat = await db.expenseCategory.findFirst({ where: { id: input.budgetCategoryId, isActive: true }, select: { id: true } });
    if (!cat) return { error: "Choose an active category." };
  }
  // The contractor tag must be a contract of the SAME site (handoff section 10).
  if (input.contractId && input.contractId !== expense.contractId) {
    const contract = await db.contract.findFirst({ where: { id: input.contractId, siteId: expense.siteId }, select: { id: true } });
    if (!contract) return { error: "Choose a contractor of this site." };
  }
  for (const [kind, value, current] of [
    ["PAY_TYPE", input.payType, expense.payType],
    ["TOKEN_SECTION", input.tokenSection, expense.tokenSection],
  ] as const) {
    if (value && value !== current) {
      const ok = await db.expenseOption.findFirst({ where: { kind, value, isActive: true }, select: { id: true } });
      if (!ok) return { error: kind === "PAY_TYPE" ? "Choose a valid Pay Type." : "Choose a valid token section." };
    }
  }

  const next = {
    amountReceived: received,
    budgetCategoryId: input.budgetCategoryId,
    payType: input.payType,
    tokenDate: input.tokenDate,
    tokenSection: input.tokenSection,
    contractId: input.contractId,
  };
  const before = {
    amountReceived: Number(expense.amountReceived),
    budgetCategoryId: expense.budgetCategoryId,
    payType: expense.payType,
    tokenDate: expense.tokenDate ? expense.tokenDate.toISOString().slice(0, 10) : null,
    tokenSection: expense.tokenSection,
    contractId: expense.contractId,
  };
  const changed = (Object.keys(next) as (keyof typeof next)[]).filter((k) => next[k] !== before[k]);
  if (changed.length === 0) return { success: true };

  await db.$transaction(async (tx) => {
    await tx.expense.update({
      where: { id: expenseId },
      data: {
        amountReceived: next.amountReceived,
        budgetCategoryId: next.budgetCategoryId,
        payType: next.payType,
        tokenDate: next.tokenDate ? isoToDbDate(next.tokenDate) : null,
        tokenSection: next.tokenSection,
        contractId: next.contractId,
      },
    });
    await writeAuditEvent(tx, {
      actor: user,
      entityType: "Expense",
      entityId: expenseId,
      action: "UPDATE",
      oldValue: Object.fromEntries(changed.map((k) => [k, before[k]])),
      newValue: Object.fromEntries(changed.map((k) => [k, next[k]])),
      reference: `Accounting fields on ${expense.particulars} at "${expense.site.name}"`,
    });
  });

  refreshModule();
  return { success: true };
}

/**
 * Admin-only soft delete (handoff section 7): the row stays in the table with
 * `deletedAt` set, every read filters it out, so it vanishes from the ledger,
 * totals, budget and tokens at once. Files are kept for the audit trail.
 */
export async function deleteExpense(expenseId: string): Promise<{ error?: string; success?: boolean }> {
  const user = await requireUser();
  if (!canAdminSiteExpense(user)) return { error: NO_PERMISSION };

  const expense = await db.expense.findFirst({
    where: { id: expenseId, deletedAt: null },
    select: {
      id: true,
      source: true,
      particulars: true,
      amountPaid: true,
      payer: true,
      expenseDate: true,
      site: { select: { name: true } },
    },
  });
  if (!expense) return { error: "Expense not found (maybe already deleted)." };
  if (expense.source === "STOCK_OUT") {
    return { error: "This expense comes from a Godown stock-out. Delete the stock-out instead." };
  }

  await db.$transaction(async (tx) => {
    const res = await tx.expense.updateMany({
      where: { id: expenseId, deletedAt: null },
      data: { deletedAt: new Date(), deletedById: user.id },
    });
    if (res.count === 0) return; // someone else deleted it a moment ago
    await writeAuditEvent(tx, {
      actor: user,
      entityType: "Expense",
      entityId: expenseId,
      action: "DELETE",
      oldValue: {
        particulars: expense.particulars,
        amountPaid: Number(expense.amountPaid),
        payer: expense.payer,
        expenseDate: expense.expenseDate.toISOString().slice(0, 10),
      },
      reference: `Deleted ${expense.particulars} at "${expense.site.name}"`,
    });
  });

  refreshModule();
  return { success: true };
}
