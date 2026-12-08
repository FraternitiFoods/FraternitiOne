import type { Prisma } from "@prisma/client";
import { SEED_APPROVER_SLOTS, SEED_CATEGORIES, SEED_OPTIONS } from "./site-expense-seed";

type SeedWriter = Pick<Prisma.TransactionClient, "expenseCategory" | "approverSlot" | "expenseOption">;

/**
 * Creates the Site Expense starting data. Idempotent and race-safe: every table
 * has a natural unique key (mainGroup+name, slot key, kind+value), so
 * `skipDuplicates` makes a second or concurrent call a no-op and never
 * overwrites what an Admin has since edited. Takes the client as a parameter
 * (no "server-only", no db singleton) so it can be unit/e2e tested.
 */
export async function ensureSiteExpenseSeed(client: SeedWriter): Promise<{
  categories: number;
  slots: number;
  options: number;
}> {
  const [categories, slots, options] = await Promise.all([
    client.expenseCategory.createMany({ data: SEED_CATEGORIES, skipDuplicates: true }),
    client.approverSlot.createMany({ data: [...SEED_APPROVER_SLOTS], skipDuplicates: true }),
    client.expenseOption.createMany({ data: SEED_OPTIONS, skipDuplicates: true }),
  ]);
  return { categories: categories.count, slots: slots.count, options: options.count };
}
