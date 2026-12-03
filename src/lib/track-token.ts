import "server-only";

import { db, ensureDbAwake } from "@/lib/db";
import { hashToken, isTokenUsable, looksLikeToken } from "@/lib/track-token-core";

/**
 * Looks a raw form-link token up. Returns null for anything wrong (malformed,
 * unknown, expired, revoked) — callers show ONE generic message so a visitor
 * can't tell which tokens exist. Only this one PO's non-financial details are
 * returned: no rates, amounts, vendor contacts or company data.
 */
export async function loadUsableTrackToken(raw: string) {
  if (!looksLikeToken(raw)) return null;
  await ensureDbAwake();
  const row = await db.poTrackToken.findUnique({
    where: { tokenHash: hashToken(raw) },
    include: {
      po: {
        select: {
          id: true,
          poNumber: true,
          poDate: true,
          site: { select: { name: true } },
          vendor: { select: { name: true } },
          category: { select: { displayName: true } },
          lines: { select: { nameSnapshot: true, qty: true, remarkSize: true }, orderBy: { id: "asc" } },
        },
      },
    },
  });
  if (!row || !isTokenUsable(row, new Date())) return null;
  return row;
}

/** Max form submissions per PO + kind through links in any rolling hour — stops a leaked link being used to flood the log. */
export const TRACK_SUBMISSIONS_PER_HOUR = 10;

export async function recentTokenSubmissions(poId: string, kind: "DISPATCH" | "RECEIVING"): Promise<number> {
  const since = new Date(Date.now() - 3_600_000);
  return kind === "DISPATCH"
    ? db.poDispatch.count({ where: { poId, submittedBy: "token", createdAt: { gte: since } } })
    : db.poReceiving.count({ where: { poId, submittedBy: "token", createdAt: { gte: since } } });
}
