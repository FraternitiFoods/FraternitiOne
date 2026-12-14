import { fromPaise, toPaise } from "./money";
import type { PayType, TokenSection } from "./types";

/**
 * Office / contractor purchases (handoff 5.12). Ref OP-0001, OP-0002 ...
 * "Covered" = register only. Otherwise one site entry: amountPaid = total,
 * amountReceived = settled, approval pending; with a token type and something
 * still payable it also goes on today's token.
 */

export type PaidBy = "OFFICE" | "CONTRACTOR" | "OTHER";

export function formatPurchaseRef(n: number): string {
  return `OP-${String(n).padStart(4, "0")}`;
}

export type PurchaseInput = {
  total: number;
  paidBy: PaidBy;
  covered: boolean;
  contractId: string | null;
  /** undefined = use the default (total if Office paid, else 0). */
  settled?: number;
  tokenType: PayType | null;
};

export type PurchasePlan =
  | { ok: false; error: string }
  | {
      ok: true;
      settled: number;
      payable: number;
      /** false = covered: register only, no entry / budget / token. */
      createEntry: boolean;
      token: { payType: PayType; section: TokenSection; tokenDate: string } | null;
    };

export function planPurchase(input: PurchaseInput, today: string): PurchasePlan {
  const total = toPaise(input.total);
  if (!(total > 0)) return { ok: false, error: "Total amount 0 se zyada likho." };
  if ((input.paidBy === "CONTRACTOR" || input.covered) && !input.contractId) {
    return { ok: false, error: "Contractor ne kharida ya contract price me shamil hai - contract chuno." };
  }
  const settledDefault = input.paidBy === "OFFICE" ? total : 0;
  const settled = Math.max(0, Math.min(input.settled === undefined ? settledDefault : toPaise(input.settled), total));
  if (input.covered) {
    return { ok: true, settled: fromPaise(settled), payable: 0, createEntry: false, token: null };
  }
  const payable = total - settled;
  const token =
    input.tokenType && payable > 0
      ? {
          payType: input.tokenType,
          section: (input.paidBy === "CONTRACTOR" ? "VENDOR_CONTRACTOR" : "OTHER_MISC") as TokenSection,
          tokenDate: today,
        }
      : null;
  return { ok: true, settled: fromPaise(settled), payable: fromPaise(payable), createEntry: true, token };
}

/** Register "payable" = max(paid - received - tokenPaid, 0). */
export function purchasePayable(e: { amountPaid: number; amountReceived: number | null; tokenPaid: number }): number {
  return fromPaise(Math.max(toPaise(e.amountPaid) - toPaise(e.amountReceived ?? 0) - toPaise(e.tokenPaid), 0));
}
