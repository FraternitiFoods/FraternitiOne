import { baseDraft, type EntryDraft } from "./drafts";
import { fromPaise, round2, toPaise } from "./money";

/** Godown (handoff 5.15). Avg rate = IN amount / IN qty; in godown = IN - OUT. */

export const STOCK_UNITS = ["Nos", "Pcs", "Set", "Mtr", "Roll", "Box", "Kg"] as const;

export type StockInLite = { qty: number; amount: number };
export type StockOutLite = { qty: number };

export type StockStatus = "MINUS" | "LOW" | "OK";

export type StockFigures = {
  inQty: number;
  inAmount: number;
  outQty: number;
  onHand: number;
  /** 0 when nothing was bought yet. */
  avgRate: number;
  status: StockStatus;
};

export function stockFigures(
  ins: readonly StockInLite[],
  outs: readonly StockOutLite[],
  minStock: number
): StockFigures {
  const inQty = ins.reduce((s, i) => s + Math.round(i.qty * 100), 0) / 100;
  const inAmount = fromPaise(ins.reduce((s, i) => s + toPaise(i.amount), 0));
  const outQty = outs.reduce((s, o) => s + Math.round(o.qty * 100), 0) / 100;
  const onHand = Math.round((inQty - outQty) * 100) / 100;
  const avgRate = inQty > 0 ? inAmount / inQty : 0;
  const status: StockStatus = onHand < 0 ? "MINUS" : onHand <= minStock ? "LOW" : "OK";
  return { inQty, inAmount, outQty, onHand, avgRate, status };
}

export const STOCK_STATUS_TEXT: Record<StockStatus, string> = {
  MINUS: "Minus, entry check karo",
  LOW: "Kam stock",
  OK: "OK",
};

/** Value of a stock-out: qty x average rate, in rupees to 2 places. */
export function stockOutValue(qty: number, avgRate: number): number {
  return round2(qty * avgRate);
}

/** Refuse a stock-out whose value is 0 (no rate yet) or whose qty is not positive. */
export function validateStockOut(qty: number, value: number): string | null {
  if (!(qty > 0)) return "Qty 0 se zyada likho.";
  if (!(toPaise(value) > 0)) return "Is item ka rate 0 hai - pehle Stock IN me rate daalo.";
  return null;
}

/** `Godown: <item> x <qty> <unit> [Godown] - <remark>` */
export function godownParticulars(item: string, qty: number, unit: string, remark: string | null | undefined): string {
  const r = (remark ?? "").trim();
  return `Godown: ${item} x ${qty}${unit ? ` ${unit}` : ""} [Godown]${r ? ` - ${r}` : ""}`;
}

/**
 * The site entry a Stock Out creates (handoff 5.15): paid = received = value, category
 * Uncategorized, approval pending (an entry with no ticks), filled by "Godown - <taken by>".
 */
export function godownEntryDraft(a: {
  siteId: string;
  date: string;
  item: string;
  qty: number;
  unit: string;
  remark: string | null | undefined;
  value: number;
  takenBy: string;
  fallbackCategory: { id: string | null; text: string };
}): EntryDraft {
  return {
    ...baseDraft({
      date: a.date,
      particulars: godownParticulars(a.item, a.qty, a.unit, a.remark),
      amountPaid: round2(a.value),
      source: "GODOWN",
    }),
    siteId: a.siteId,
    amountReceived: round2(a.value),
    categoryId: a.fallbackCategory.id,
    categoryText: a.fallbackCategory.text,
    originalCategory: a.fallbackCategory.text,
    filledBy: `Godown${a.takenBy.trim() ? ` - ${a.takenBy.trim()}` : ""}`,
  };
}

/** What changes on the linked entry when a Stock Out is edited or a Stock In re-values it. Approvals / token are never touched. */
export function godownEntryPatch(a: {
  siteId: string;
  date: string;
  item: string;
  qty: number;
  unit: string;
  remark: string | null | undefined;
  value: number;
}) {
  return {
    siteId: a.siteId,
    date: a.date,
    particulars: godownParticulars(a.item, a.qty, a.unit, a.remark),
    amountPaid: round2(a.value),
    amountReceived: round2(a.value),
  };
}
