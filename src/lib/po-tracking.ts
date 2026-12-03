/**
 * PO tracking status rules, copied from the sheet's PO Tracker (PO_Tracking.js).
 * Pure functions (no DB, no clock — `today` is passed in) so they are unit-tested.
 *
 *   Dispatch status : Pending (nothing) / Partial / Complete (a "Full" dispatch was recorded)
 *   Receiving status: Pending / Partially Received / Received / Received with Damage
 *   Overall         : the receiving status when receiving has started, otherwise
 *                     Delivery Delayed -> Dispatched | Partially Dispatched -> Dispatch Delayed -> Awaiting Dispatch
 *   Days delayed    : today - expected date, for the two "Delayed" statuses; 0 otherwise.
 */

export type DispatchStatus = "Pending" | "Partial" | "Complete";
export type ReceivingStatus = "Pending" | "Partially Received" | "Received" | "Received with Damage";
export type OverallStatus =
  | ReceivingStatus
  | "Delivery Delayed"
  | "Dispatched"
  | "Partially Dispatched"
  | "Dispatch Delayed"
  | "Awaiting Dispatch";

export function dispatchStatusOf(dispatches: { type: "FULL" | "PARTIAL" }[]): DispatchStatus {
  if (dispatches.length === 0) return "Pending";
  return dispatches.some((d) => d.type === "FULL") ? "Complete" : "Partial";
}

/** "With damage" wins (the sheet treats a receipt type containing "damage" as its own status), then Full, then Partial. */
export function receivingStatusOf(receivings: { type: "FULL" | "PARTIAL" | "WITH_DAMAGE" }[]): ReceivingStatus {
  if (receivings.length === 0) return "Pending";
  if (receivings.some((r) => r.type === "WITH_DAMAGE")) return "Received with Damage";
  if (receivings.some((r) => r.type === "FULL")) return "Received";
  return "Partially Received";
}

/** Whole days between two date-only values (both at UTC midnight). */
export function dayDiff(a: Date, b: Date): number {
  return Math.round((a.getTime() - b.getTime()) / 86_400_000);
}

/** Today's calendar date in India as a UTC-midnight Date, so it compares with the date-only fields stored on a PO. */
export function todayIst(now: Date = new Date()): Date {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
  return new Date(`${parts}T00:00:00.000Z`);
}

export type TrackingState = {
  dispatch: DispatchStatus;
  receiving: ReceivingStatus;
  overall: OverallStatus;
  daysDelayed: number;
};

export function trackingStateOf(params: {
  dispatches: { type: "FULL" | "PARTIAL" }[];
  receivings: { type: "FULL" | "PARTIAL" | "WITH_DAMAGE" }[];
  expectedDispatchOn: Date | null;
  expectedDeliveryOn: Date | null;
  today: Date;
}): TrackingState {
  const dispatch = dispatchStatusOf(params.dispatches);
  const receiving = receivingStatusOf(params.receivings);

  if (receiving !== "Pending") return { dispatch, receiving, overall: receiving, daysDelayed: 0 };

  if (dispatch !== "Pending") {
    if (params.expectedDeliveryOn && params.expectedDeliveryOn < params.today) {
      return { dispatch, receiving, overall: "Delivery Delayed", daysDelayed: dayDiff(params.today, params.expectedDeliveryOn) };
    }
    return { dispatch, receiving, overall: dispatch === "Complete" ? "Dispatched" : "Partially Dispatched", daysDelayed: 0 };
  }

  if (params.expectedDispatchOn && params.expectedDispatchOn < params.today) {
    return { dispatch, receiving, overall: "Dispatch Delayed", daysDelayed: dayDiff(params.today, params.expectedDispatchOn) };
  }
  return { dispatch, receiving, overall: "Awaiting Dispatch", daysDelayed: 0 };
}

/** The sheet's "Pending & Delayed" list: everything that is not plainly "Received". */
export function isPendingOverall(overall: OverallStatus): boolean {
  return overall !== "Received";
}

export function isDelayedOverall(overall: OverallStatus): boolean {
  return overall === "Dispatch Delayed" || overall === "Delivery Delayed";
}

/**
 * Reminder rules (sheet trkSendPendingPOs): the dispatcher is mailed one day
 * before the expected dispatch date, the site supervisor one day before the
 * expected delivery date — once per PO, and only while that step is still open.
 */
export function dispatchReminderDue(params: { expectedDispatchOn: Date | null; alreadySent: boolean; dispatch: DispatchStatus; today: Date }): boolean {
  if (params.alreadySent || !params.expectedDispatchOn || params.dispatch !== "Pending") return false;
  return dayDiff(params.expectedDispatchOn, params.today) <= 1;
}

export function deliveryReminderDue(params: { expectedDeliveryOn: Date | null; alreadySent: boolean; receiving: ReceivingStatus; today: Date }): boolean {
  if (params.alreadySent || !params.expectedDeliveryOn || params.receiving !== "Pending") return false;
  return dayDiff(params.expectedDeliveryOn, params.today) <= 1;
}
