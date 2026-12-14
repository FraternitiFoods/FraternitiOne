import "server-only";

import { db } from "@/lib/db";
import { buildCategorySeedRows } from "./seed";

/**
 * Idempotent: inserts any missing seeded category, never touches existing rows (so Admin additions and
 * edits survive). Cheap when nothing is missing (one count).
 */
export async function ensureSiteExpSeed(): Promise<number> {
  const rows = buildCategorySeedRows();
  const have = await db.siteExpCategory.count();
  if (have >= rows.length) return 0;
  const res = await db.siteExpCategory.createMany({ data: rows, skipDuplicates: true });
  return res.count;
}
