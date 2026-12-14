import { round2, toPaise, fromPaise } from "./money";
import {
  APPROVER_SLOTS,
  type ApproverSlot,
  type EntryLite,
  type Tick,
} from "./types";

/** Payers whose spend the company still has to reimburse (handoff 5.3). */
export const REIMBURSABLE_PAYERS: readonly string[] = ["Site Supervisor"];

export const SITE_FORM_PAYERS: readonly string[] = ["Site Supervisor", "Office", "KM Sir Payment", "Locally by Franchise"];
export const SITE_FORM_MODES: readonly string[] = ["UPI", "OTHER"];

function isReimbursable(payer: string): boolean {
  const p = payer.trim().toLowerCase();
  return REIMBURSABLE_PAYERS.some((r) => r.toLowerCase() === p);
}

/**
 * Handoff 5.3. Payer "Site Supervisor" => reimbursement pending (received empty).
 * Any other non-empty payer => received = paid and " [Payer]" is appended to the
 * particulars. No payer (manual entry) => nothing changes, received stays empty.
 */
export function applyPayerRule(input: {
  payer: string | null | undefined;
  amountPaid: number;
  particulars: string;
}): { amountReceived: number | null; particulars: string } {
  const payer = (input.payer ?? "").trim();
  if (!payer || isReimbursable(payer)) {
    return { amountReceived: null, particulars: input.particulars };
  }
  return { amountReceived: round2(input.amountPaid), particulars: `${input.particulars} [${payer}]` };
}

/** Amount still to be reimbursed on one entry (never negative). */
export function leftToReimburse(e: Pick<EntryLite, "amountPaid" | "amountReceived">): number {
  return fromPaise(Math.max(toPaise(e.amountPaid) - toPaise(e.amountReceived ?? 0), 0));
}

// ---------------------------------------------------------------- approvals

/** Any ONE tick = approved (handoff 5.10). All ticks removed = not approved. */
export function isApproved(ticks: readonly Pick<Tick, "slot">[]): boolean {
  return ticks.length > 0;
}

export type ApprovalTone = "none" | "partial" | "full";

/** 0 ticks: no colour; 1-2: yellow; 3: green. */
export function approvalTone(tickCount: number): ApprovalTone {
  if (tickCount <= 0) return "none";
  return tickCount >= APPROVER_SLOTS.length ? "full" : "partial";
}

export type ApprovalActor = { name: string; role: string };

/** Admin can tick every slot; later roles tick only their own (kept in one place). */
export function canTickSlot(actor: { role: string }, slot: ApproverSlot, ownSlot: ApproverSlot | null = null): boolean {
  if (actor.role === "ADMIN") return true;
  return ownSlot !== null && ownSlot === slot;
}

export type TickChange = {
  ticks: Tick[];
  /** What to write to the audit log, or null when nothing changed. */
  log: { action: "TICK" | "UNTICK"; slot: ApproverSlot; by: string; at: string } | null;
};

/** Set one slot ticked / unticked. Idempotent: ticking an already-ticked slot changes nothing. */
export function setTick(
  current: readonly Tick[],
  slot: ApproverSlot,
  ticked: boolean,
  by: string,
  at: Date
): TickChange {
  const has = current.some((t) => t.slot === slot);
  if (ticked === has) return { ticks: [...current], log: null };
  const iso = at.toISOString();
  if (ticked) {
    return {
      ticks: [...current, { slot, byName: by, at: iso }],
      log: { action: "TICK", slot, by, at: iso },
    };
  }
  return {
    ticks: current.filter((t) => t.slot !== slot),
    log: { action: "UNTICK", slot, by, at: iso },
  };
}

/** "Approve all pending of this site": the entries to tick, i.e. live site entries with no tick yet. */
export function pendingForSite(entries: readonly EntryLite[], siteId: string): EntryLite[] {
  return entries.filter((e) => !e.deleted && !e.isAdvance && e.siteId === siteId && !isApproved(e.ticks));
}

// ------------------------------------------------------------- edit locking

export type EntryEditableField =
  | "date"
  | "particulars"
  | "amountPaid"
  | "amountReceived"
  | "billReceived"
  | "trackingId"
  | "filedPrinted"
  | "categoryId"
  | "payType"
  | "tokenDate"
  | "tokenSection"
  | "tokenPaid"
  | "contractId";

/** Date, particulars and amount paid are locked once an entry exists (handoff 5.9); delete + re-enter instead. */
export const LOCKED_FIELDS: readonly EntryEditableField[] = ["date", "particulars", "amountPaid"];

export function isFieldLocked(field: EntryEditableField): boolean {
  return LOCKED_FIELDS.includes(field);
}
