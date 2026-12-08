import { leftToReimburse, roundMoney } from "./site-expense-calc";
import { percentOf } from "./site-expense-report-calc";

/**
 * Pure Contracts math (handoff section 10): the C-001 style id, and Paid /
 * Balance / % paid / Status from the agreed price and the amount paid. No DB,
 * no server-only: unit-tested.
 */

/** Next id after the existing ones: C-001, C-002 ... C-999, C-1000. Reads the NUMBER, so "C-1000" sorts after "C-999". */
export function nextContractCode(existing: readonly string[]): string {
  let max = 0;
  for (const code of existing) {
    const m = /^C-(\d+)$/.exec(code);
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `C-${String(max + 1).padStart(3, "0")}`;
}

export type ContractStatus = "NOT_STARTED" | "IN_PROGRESS" | "FULLY_PAID";

export const CONTRACT_STATUS_LABELS: Record<ContractStatus, string> = {
  NOT_STARTED: "Not started",
  IN_PROGRESS: "In progress",
  FULLY_PAID: "Fully paid",
};

export type ContractProgress = {
  paid: number;
  /** Agreed price - paid. Negative when more than the price has been paid. */
  balance: number;
  /** Paid as a percentage of the agreed price (one decimal); can pass 100 when overpaid. */
  pct: number;
  status: ContractStatus;
  overpaid: boolean;
};

/**
 * Paid to date is the sum of the Amount Paid of the entries tagged to the
 * contract. Status: nothing paid = Not started, paid >= price = Fully paid,
 * anything between = In progress.
 */
export function contractProgress(agreedPrice: number, paid: number): ContractProgress {
  const paidRounded = roundMoney(paid);
  const balance = leftToReimburse(agreedPrice, paidRounded);
  const status: ContractStatus = paidRounded <= 0 ? "NOT_STARTED" : paidRounded >= agreedPrice ? "FULLY_PAID" : "IN_PROGRESS";
  return {
    paid: paidRounded,
    balance,
    pct: percentOf(paidRounded, agreedPrice),
    status,
    overpaid: paidRounded > agreedPrice,
  };
}

/** The most we accept as one contract's price (₹100 crore): catches typos. */
export const MAX_CONTRACT_PRICE = 1_000_000_000;
