import { db } from "@/lib/db";

/** A day still open this long after check in is considered forgotten (night shifts stay open: 14 h < any real shift). */
export const FORGOTTEN_AFTER_HOURS = 14;

/**
 * End-of-day job (docs/attendance-plan.md section 12): days that were never checked out become NO_CHECKOUT and go to the
 * Admin review queue. Hours are not invented. Days an Admin already reviewed keep their decision.
 * `userIds` only narrows the run for tests.
 */
export async function closeForgottenDays(now: Date = new Date(), opts: { userIds?: string[] } = {}): Promise<{ closed: number }> {
  const cutoff = new Date(now.getTime() - FORGOTTEN_AFTER_HOURS * 3_600_000);
  const base = { status: "OPEN" as const, checkOutAt: null, checkInAt: { lt: cutoff }, ...(opts.userIds ? { userId: { in: opts.userIds } } : {}) };
  const unreviewed = await db.attDay.updateMany({ where: { ...base, reviewedAt: null }, data: { status: "NO_CHECKOUT", reviewStatus: "PENDING", trackingTokenHash: null } });
  const reviewed = await db.attDay.updateMany({ where: { ...base, reviewedAt: { not: null } }, data: { status: "NO_CHECKOUT", trackingTokenHash: null } });
  return { closed: unreviewed.count + reviewed.count };
}
