"use server";

import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { writeAuditEvent } from "@/lib/audit";
import { canAdminSiteExpense } from "@/lib/permissions";
import {
  ApproverSlotInputSchema,
  CategoryInputSchema,
  OptionCreateSchema,
  OptionUpdateSchema,
  SiteAccessSchema,
  optionValueFromLabel,
} from "@/lib/site-expense-input";
import { FIXED_VALUE_KINDS, PAYER_SITE_SUPERVISOR } from "@/lib/site-expense-seed";

export type ActionState = { error?: string; success?: boolean } | undefined;

const NO_PERMISSION = "You don't have permission to do this.";
const SETTINGS_PATH = "/site-expense/settings";

function isUniqueViolation(err: unknown): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002";
}

/** New categories go to the end of their group; a brand-new group goes after every existing one. */
async function nextSortOrder(mainGroup: string): Promise<number> {
  const inGroup = await db.expenseCategory.aggregate({ where: { mainGroup }, _max: { sortOrder: true } });
  if (inGroup._max.sortOrder !== null) return inGroup._max.sortOrder + 1;
  const all = await db.expenseCategory.aggregate({ _max: { sortOrder: true } });
  return (all._max.sortOrder ?? 0) + 10;
}

export async function createCategory(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const user = await requireUser();
  if (!canAdminSiteExpense(user)) return { error: NO_PERMISSION };

  const parsed = CategoryInputSchema.safeParse({
    mainGroup: formData.get("mainGroup"),
    name: formData.get("name"),
    formGroup: formData.get("formGroup"),
    isActive: formData.get("isActive"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  const data = parsed.data;

  try {
    const sortOrder = await nextSortOrder(data.mainGroup);
    await db.$transaction(async (tx) => {
      const created = await tx.expenseCategory.create({ data: { ...data, sortOrder } });
      await writeAuditEvent(tx, {
        actor: user,
        entityType: "ExpenseCategory",
        entityId: created.id,
        action: "CREATE",
        newValue: { ...data, sortOrder },
        reference: "Site Expense settings",
      });
    });
  } catch (err) {
    if (isUniqueViolation(err)) return { error: "That group already has a category with this name." };
    throw err;
  }

  revalidatePath("/site-expense", "layout"); // the budget grid and every category dropdown read these rows
  return { success: true };
}

export async function updateCategory(
  categoryId: string,
  _prev: ActionState,
  formData: FormData
): Promise<ActionState> {
  const user = await requireUser();
  if (!canAdminSiteExpense(user)) return { error: NO_PERMISSION };

  const existing = await db.expenseCategory.findUnique({ where: { id: categoryId } });
  if (!existing) return { error: "Category not found." };

  const parsed = CategoryInputSchema.safeParse({
    mainGroup: formData.get("mainGroup"),
    name: formData.get("name"),
    formGroup: formData.get("formGroup"),
    isActive: formData.get("isActive"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  const data = parsed.data;

  try {
    const sortOrder = data.mainGroup === existing.mainGroup ? existing.sortOrder : await nextSortOrder(data.mainGroup);
    await db.$transaction(async (tx) => {
      await tx.expenseCategory.update({ where: { id: categoryId }, data: { ...data, sortOrder } });
      await writeAuditEvent(tx, {
        actor: user,
        entityType: "ExpenseCategory",
        entityId: categoryId,
        action: "UPDATE",
        oldValue: {
          mainGroup: existing.mainGroup,
          name: existing.name,
          formGroup: existing.formGroup,
          isActive: existing.isActive,
        },
        newValue: data,
        reference: "Site Expense settings",
      });
    });
  } catch (err) {
    if (isUniqueViolation(err)) return { error: "That group already has a category with this name." };
    throw err;
  }

  revalidatePath("/site-expense", "layout");
  return { success: true };
}

export async function updateApproverSlot(
  slotId: string,
  _prev: ActionState,
  formData: FormData
): Promise<ActionState> {
  const user = await requireUser();
  if (!canAdminSiteExpense(user)) return { error: NO_PERMISSION };

  const existing = await db.approverSlot.findUnique({ where: { id: slotId } });
  if (!existing) return { error: "Approver slot not found." };

  const parsed = ApproverSlotInputSchema.safeParse({
    label: formData.get("label"),
    userId: formData.get("userId"),
    isActive: formData.get("isActive"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  const data = parsed.data;

  if (data.userId) {
    const target = await db.user.findUnique({ where: { id: data.userId }, select: { isActive: true, role: true } });
    if (!target || !target.isActive || target.role === "FRANCHISEE") {
      return { error: "Pick an active internal user." };
    }
  }

  await db.$transaction(async (tx) => {
    await tx.approverSlot.update({ where: { id: slotId }, data });
    await writeAuditEvent(tx, {
      actor: user,
      entityType: "ApproverSlot",
      entityId: slotId,
      action: "UPDATE",
      oldValue: { label: existing.label, userId: existing.userId, isActive: existing.isActive },
      newValue: data,
      reference: `Site Expense approver ${existing.key}`,
    });
  });

  revalidatePath(SETTINGS_PATH);
  return { success: true };
}

export async function createOption(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const user = await requireUser();
  if (!canAdminSiteExpense(user)) return { error: NO_PERMISSION };

  const parsed = OptionCreateSchema.safeParse({ kind: formData.get("kind"), label: formData.get("label") });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  const { kind, label } = parsed.data;

  // Pay types and token sections are wired into the app (A/B/P columns, the 3 token sections).
  if (FIXED_VALUE_KINDS.includes(kind)) return { error: "This list can't have options added." };

  const value = optionValueFromLabel(label);
  if (!value) return { error: "Label needs at least one letter or number." };

  try {
    const last = await db.expenseOption.aggregate({ where: { kind }, _max: { sortOrder: true } });
    const sortOrder = (last._max.sortOrder ?? 0) + 1;
    await db.$transaction(async (tx) => {
      const created = await tx.expenseOption.create({ data: { kind, value, label, sortOrder } });
      await writeAuditEvent(tx, {
        actor: user,
        entityType: "ExpenseOption",
        entityId: created.id,
        action: "CREATE",
        newValue: { kind, value, label },
        reference: "Site Expense settings",
      });
    });
  } catch (err) {
    if (isUniqueViolation(err)) return { error: "An option with this name already exists in this list." };
    throw err;
  }

  revalidatePath(SETTINGS_PATH);
  return { success: true };
}

export async function updateOption(
  optionId: string,
  _prev: ActionState,
  formData: FormData
): Promise<ActionState> {
  const user = await requireUser();
  if (!canAdminSiteExpense(user)) return { error: NO_PERMISSION };

  const existing = await db.expenseOption.findUnique({ where: { id: optionId } });
  if (!existing) return { error: "Option not found." };

  const parsed = OptionUpdateSchema.safeParse({ label: formData.get("label"), isActive: formData.get("isActive") });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  const data = parsed.data;

  // Pay types and token sections are always all available, and the "Site Supervisor"
  // payer drives the Received rule, so none of those may be switched off.
  const mustStayActive =
    FIXED_VALUE_KINDS.includes(existing.kind) || (existing.kind === "PAYER" && existing.value === PAYER_SITE_SUPERVISOR);
  if (mustStayActive && !data.isActive) return { error: "This option can't be switched off; rename it instead." };

  await db.$transaction(async (tx) => {
    await tx.expenseOption.update({ where: { id: optionId }, data });
    await writeAuditEvent(tx, {
      actor: user,
      entityType: "ExpenseOption",
      entityId: optionId,
      action: "UPDATE",
      oldValue: { label: existing.label, isActive: existing.isActive },
      newValue: data,
      reference: `Site Expense ${existing.kind} ${existing.value}`,
    });
  });

  revalidatePath(SETTINGS_PATH);
  return { success: true };
}

export async function grantSiteAccess(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const user = await requireUser();
  if (!canAdminSiteExpense(user)) return { error: NO_PERMISSION };

  const parsed = SiteAccessSchema.safeParse({ userId: formData.get("userId"), siteId: formData.get("siteId") });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  const { userId, siteId } = parsed.data;

  const [target, site] = await Promise.all([
    db.user.findUnique({ where: { id: userId }, select: { isActive: true, role: true, name: true } }),
    db.site.findUnique({ where: { id: siteId }, select: { isActive: true, name: true } }),
  ]);
  if (!target || !target.isActive || target.role === "FRANCHISEE") return { error: "Pick an active internal user." };
  if (!site || !site.isActive) return { error: "Pick an active site." };

  try {
    await db.$transaction(async (tx) => {
      const created = await tx.siteExpenseSiteAccess.create({ data: { userId, siteId } });
      await writeAuditEvent(tx, {
        actor: user,
        entityType: "SiteExpenseSiteAccess",
        entityId: created.id,
        action: "CREATE",
        newValue: { userId, siteId },
        reference: `${target.name} -> ${site.name}`,
      });
    });
  } catch (err) {
    if (isUniqueViolation(err)) return { error: "That user already has access to this site." };
    throw err;
  }

  revalidatePath(SETTINGS_PATH);
  return { success: true };
}

export async function revokeSiteAccess(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const user = await requireUser();
  if (!canAdminSiteExpense(user)) return { error: NO_PERMISSION };

  const accessId = formData.get("accessId");
  if (typeof accessId !== "string" || !accessId) return { error: "Invalid input." };

  const existing = await db.siteExpenseSiteAccess.findUnique({
    where: { id: accessId },
    select: { userId: true, siteId: true, user: { select: { name: true } }, site: { select: { name: true } } },
  });
  if (!existing) return { success: true }; // already gone: nothing to do

  await db.$transaction(async (tx) => {
    await tx.siteExpenseSiteAccess.delete({ where: { id: accessId } });
    await writeAuditEvent(tx, {
      actor: user,
      entityType: "SiteExpenseSiteAccess",
      entityId: accessId,
      action: "DELETE",
      oldValue: { userId: existing.userId, siteId: existing.siteId },
      reference: `${existing.user.name} -> ${existing.site.name}`,
    });
  });

  revalidatePath(SETTINGS_PATH);
  return { success: true };
}
