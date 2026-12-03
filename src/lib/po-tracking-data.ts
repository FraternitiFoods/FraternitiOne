import "server-only";

import { db } from "@/lib/db";
import { trackingStateOf, todayIst, type TrackingState } from "@/lib/po-tracking";

export type TrackingRow = {
  id: string;
  poNumber: string;
  poDate: Date;
  siteName: string;
  vendorName: string;
  categoryName: string;
  itemCount: number;
  total: number;
  expectedDispatchOn: Date | null;
  expectedDeliveryOn: Date | null;
  lastDispatchOn: Date | null;
  lastReceivingOn: Date | null;
  state: TrackingState;
};

/**
 * The sheet's PO Tracker (one row per PO, which on the website is always one
 * site) with its derived statuses. `pendingOnly` = the sheet's "Pending &
 * Delayed" tab: everything not plainly "Received", most delayed first.
 */
export async function getTrackingRows(opts: { pendingOnly: boolean }): Promise<TrackingRow[]> {
  const today = todayIst();
  const pos = await db.purchaseOrder.findMany({
    orderBy: { createdAt: "desc" },
    include: {
      site: { select: { name: true } },
      vendor: { select: { name: true } },
      category: { select: { displayName: true } },
      dispatches: { select: { type: true, dispatchDate: true } },
      receivings: { select: { type: true, receivingDate: true } },
      _count: { select: { lines: true } },
    },
  });

  const rows = pos.map<TrackingRow>((po) => ({
    id: po.id,
    poNumber: po.poNumber,
    poDate: po.poDate,
    siteName: po.site.name,
    vendorName: po.vendor.name,
    categoryName: po.category.displayName,
    itemCount: po._count.lines,
    total: Number(po.total),
    expectedDispatchOn: po.expectedDispatchOn,
    expectedDeliveryOn: po.expectedDeliveryOn,
    lastDispatchOn: po.dispatches.reduce<Date | null>((m, d) => (!m || d.dispatchDate > m ? d.dispatchDate : m), null),
    lastReceivingOn: po.receivings.reduce<Date | null>((m, r) => (!m || r.receivingDate > m ? r.receivingDate : m), null),
    state: trackingStateOf({
      dispatches: po.dispatches,
      receivings: po.receivings,
      expectedDispatchOn: po.expectedDispatchOn,
      expectedDeliveryOn: po.expectedDeliveryOn,
      today,
    }),
  }));

  if (!opts.pendingOnly) return rows;
  return rows.filter((r) => r.state.overall !== "Received").sort((a, b) => b.state.daysDelayed - a.state.daysDelayed);
}
