"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { writeAuditEvent } from "@/lib/audit";
import { canAdminSiteExpense } from "@/lib/permissions";
import { parseBudgetInfoForm } from "@/lib/site-expense-input";
import { isoToDbDate, dbDateToIso } from "@/lib/site-expense-calc";
import { parseExpectedFields } from "@/lib/site-expense-budget-calc";

export type BudgetActionState = { error?: string; success?: boolean; message?: string } | undefined;

const NO_PERMISSION = "You don't have permission to do this.";

/** Project info block of the Budget tab (Admin). Empty fields clear the value. */
export async function saveSiteBudgetInfo(
  siteId: string,
  _prev: BudgetActionState,
  formData: FormData
): Promise<BudgetActionState> {
  const user = await requireUser();
  if (!canAdminSiteExpense(user)) return { error: NO_PERMISSION };

  const site = await db.site.findUnique({ where: { id: siteId }, select: { name: true } });
  if (!site) return { error: "Site not found." };

  const parsed = parseBudgetInfoForm(Object.fromEntries(formData.entries()));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  const data = parsed.data;

  const existing = await db.siteBudgetInfo.findUnique({ where: { siteId } });
  const row = {
    projectName: data.projectName,
    startDate: data.startDate ? isoToDbDate(data.startDate) : null,
    endDate: data.endDate ? isoToDbDate(data.endDate) : null,
    location: data.location,
    managerName: data.managerName,
    areaSqft: data.areaSqft,
  };

  await db.$transaction(async (tx) => {
    await tx.siteBudgetInfo.upsert({ where: { siteId }, create: { siteId, ...row }, update: row });
    await writeAuditEvent(tx, {
      actor: user,
      entityType: "SiteBudgetInfo",
      entityId: siteId,
      action: existing ? "UPDATE" : "CREATE",
      oldValue: existing
        ? {
            projectName: existing.projectName,
            startDate: existing.startDate ? dbDateToIso(existing.startDate) : null,
            endDate: existing.endDate ? dbDateToIso(existing.endDate) : null,
            location: existing.location,
            managerName: existing.managerName,
            areaSqft: existing.areaSqft ? Number(existing.areaSqft) : null,
          }
        : undefined,
      newValue: data,
      reference: `Budget project info for "${site.name}"`,
    });
  });

  revalidatePath("/site-expense", "layout");
  return { success: true, message: "Project info saved." };
}

/**
 * Saves the whole Expected column in one go (Admin). Only changed rows are
 * written; a blank or 0 removes the row's budget. One audit event lists every
 * change as category + from + to.
 */
export async function saveSiteBudgetExpected(
  siteId: string,
  _prev: BudgetActionState,
  formData: FormData
): Promise<BudgetActionState> {
  const user = await requireUser();
  if (!canAdminSiteExpense(user)) return { error: NO_PERMISSION };

  const site = await db.site.findUnique({ where: { id: siteId }, select: { name: true } });
  if (!site) return { error: "Site not found." };

  const parsed = parseExpectedFields(Object.fromEntries(formData.entries()));
  if (!parsed.ok) {
    const cat = await db.expenseCategory.findUnique({ where: { id: parsed.categoryId }, select: { name: true } });
    return { error: `${cat ? `${cat.name}: ` : ""}${parsed.error}` };
  }

  const ids = [...parsed.amounts.keys()];
  const [categories, lines] = await Promise.all([
    db.expenseCategory.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } }),
    db.siteBudgetLine.findMany({ where: { siteId, categoryId: { in: ids } }, select: { categoryId: true, expectedAmount: true } }),
  ]);
  const names = new Map(categories.map((c) => [c.id, c.name]));
  if (ids.some((id) => !names.has(id))) return { error: "A category in the form no longer exists. Reload the page." };
  const before = new Map(lines.map((l) => [l.categoryId, Number(l.expectedAmount)]));

  const changes = ids
    .map((id) => ({ id, name: names.get(id) as string, from: before.get(id) ?? 0, to: parsed.amounts.get(id) as number }))
    .filter((c) => c.from !== c.to);
  if (changes.length === 0) return { success: true, message: "Nothing changed." };

  await db.$transaction(
    async (tx) => {
      for (const c of changes) {
        if (c.to === 0) {
          await tx.siteBudgetLine.deleteMany({ where: { siteId, categoryId: c.id } });
        } else {
          await tx.siteBudgetLine.upsert({
            where: { siteId_categoryId: { siteId, categoryId: c.id } },
            create: { siteId, categoryId: c.id, expectedAmount: c.to },
            update: { expectedAmount: c.to },
          });
        }
      }
      await writeAuditEvent(tx, {
        actor: user,
        entityType: "SiteBudgetLine",
        entityId: siteId,
        action: "UPDATE",
        oldValue: Object.fromEntries(changes.map((c) => [c.name, c.from])),
        newValue: Object.fromEntries(changes.map((c) => [c.name, c.to])),
        reference: `Expected budget for "${site.name}" (${changes.length} ${changes.length === 1 ? "category" : "categories"})`,
      });
    },
    { timeout: 30_000, maxWait: 10_000 }
  );

  revalidatePath("/site-expense", "layout");
  return { success: true, message: `Saved ${changes.length} ${changes.length === 1 ? "change" : "changes"}.` };
}
