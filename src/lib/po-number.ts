import "server-only";

import { db } from "@/lib/db";
import type { PoSerialFloor } from "@/lib/app-settings";
import { financialYearOf, formatPoNumber, parsePoSerial, normalizePoPrefix } from "@/lib/po-number-format";

export { financialYearOf, formatPoNumber, parsePoSerial, normalizePoPrefix };

/**
 * Next serial for this prefix + financial year (sheet poConfirm): one more than
 * the highest serial already issued for that FY, restarting at 0001 every
 * April. `floor` is the last number the sheet had already used (confirmed by a
 * human at import time) so the website continues after it instead of
 * restarting at 0001 for the current FY.
 *
 * Derived from the highest existing `PurchaseOrder.poNumber` instead of a
 * separate counter row (no extra state to keep in sync); a unique constraint
 * on `poNumber` still catches a rare simultaneous create and
 * createPurchaseOrders retries by recomputing this.
 */
export async function nextPoSerial(prefix: string, fy: string, floor: PoSerialFloor | null): Promise<number> {
  const existing = await db.purchaseOrder.findMany({
    where: { poNumber: { startsWith: `${prefix}/${fy}/` } },
    select: { poNumber: true },
  });
  let max = floor && floor.fy === fy ? floor.serial : 0;
  for (const { poNumber } of existing) {
    const n = parsePoSerial(poNumber, prefix, fy);
    if (n !== null && n > max) max = n;
  }
  return max + 1;
}
