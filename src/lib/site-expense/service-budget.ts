import "server-only";

import type { Actor } from "./access";
import { dateFromKey, isValidDateKey } from "./dates";
import { fail, writeLog, txn } from "./service-core";

export type BudgetInfoInput = {
  projectName: string | null;
  startDate: string | null;
  endDate: string | null;
  location: string | null;
  manager: string | null;
  areaSqft: number | null;
};

export async function saveBudgetInfo(siteId: string, input: BudgetInfoInput, actor: Actor) {
  for (const d of [input.startDate, input.endDate]) if (d && !isValidDateKey(d)) fail("Sahi date chuno.");
  if (input.startDate && input.endDate && input.endDate < input.startDate) fail("End date, start date se pehle nahi ho sakti.");
  if (input.areaSqft !== null && !(input.areaSqft >= 0)) fail("Area negative nahi ho sakta.");
  const data = {
    projectName: input.projectName?.trim() || null,
    startDate: input.startDate ? dateFromKey(input.startDate) : null,
    endDate: input.endDate ? dateFromKey(input.endDate) : null,
    location: input.location?.trim() || null,
    manager: input.manager?.trim() || null,
    areaSqft: input.areaSqft,
  };
  await txn(async (tx) => {
    const site = await tx.siteExpSite.findUnique({ where: { id: siteId } });
    if (!site) fail("Site nahi mili.");
    await tx.siteExpBudgetInfo.upsert({ where: { siteId }, create: { siteId, ...data }, update: data });
    await writeLog(tx, { actor, entityType: "BudgetInfo", entityId: siteId, action: "UPDATE", newValue: input });
  });
}

/** Save only the changed Expected cells. amount null / blank removes the budget line. */
export async function saveExpected(siteId: string, cells: { categoryId: string; amount: number | null }[], actor: Actor) {
  await txn(async (tx) => {
    const site = await tx.siteExpSite.findUnique({ where: { id: siteId } });
    if (!site) fail("Site nahi mili.");
    for (const c of cells) {
      if (c.amount !== null && !(c.amount >= 0)) fail("Expected amount negative nahi ho sakta.");
      const old = await tx.siteExpExpectedBudget.findUnique({ where: { siteId_categoryId: { siteId, categoryId: c.categoryId } } });
      if (c.amount === null) {
        if (old) await tx.siteExpExpectedBudget.delete({ where: { siteId_categoryId: { siteId, categoryId: c.categoryId } } });
      } else {
        await tx.siteExpExpectedBudget.upsert({
          where: { siteId_categoryId: { siteId, categoryId: c.categoryId } },
          create: { siteId, categoryId: c.categoryId, amount: c.amount },
          update: { amount: c.amount },
        });
      }
      await writeLog(tx, { actor, entityType: "ExpectedBudget", entityId: `${siteId}:${c.categoryId}`, action: "UPDATE", oldValue: { amount: old ? Number(old.amount.toString()) : null }, newValue: { amount: c.amount } });
    }
  });
}
