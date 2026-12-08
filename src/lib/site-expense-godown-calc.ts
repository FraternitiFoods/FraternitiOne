/**
 * Pure Godown math (handoff section 11). Quantities have 2 decimals and rates
 * are in rupees with 2 decimals, so everything is computed in whole hundredths
 * (no float drift). The "average rate" is the quantity-weighted average of the
 * rates of all Stock Ins of an item. A Stock Out takes the average rate at the
 * moment it is made and keeps it (so a later Stock In at another rate never
 * rewrites old expenses). No DB, no server-only: unit-tested.
 */

const hundredths = (n: number): number => Math.round(n * 100);

/** qty x rate in rupees, rounded to the paisa. */
export function lineValue(qty: number, rate: number): number {
  return Math.round((hundredths(qty) * hundredths(rate)) / 100) / 100;
}

export type RatedQty = { qty: number; rate: number };

/** Quantity-weighted average rate of the stock that came in (0 when nothing came in). */
export function weightedAverageRate(ins: readonly RatedQty[]): number {
  let qtyH = 0;
  let valueP = 0; // qtyH * ratePaise, in 1e-4 rupees
  for (const i of ins) {
    qtyH += hundredths(i.qty);
    valueP += hundredths(i.qty) * hundredths(i.rate);
  }
  if (qtyH <= 0) return 0;
  return Math.round(valueP / qtyH) / 100;
}

export type StockStatus = "OK" | "LOW";

export type StockLevel = {
  totalIn: number;
  totalOut: number;
  inGodown: number;
  avgRate: number;
  stockValue: number;
  status: StockStatus;
};

/** "Low stock" when the quantity in the godown is below the item's minimum (a minimum of 0 never alerts). */
export function stockLevel(params: { ins: readonly RatedQty[]; totalOut: number; minStock: number }): StockLevel {
  const totalInH = params.ins.reduce((n, i) => n + hundredths(i.qty), 0);
  const totalOutH = hundredths(params.totalOut);
  const inGodownH = totalInH - totalOutH;
  const avgRate = weightedAverageRate(params.ins);
  return {
    totalIn: totalInH / 100,
    totalOut: totalOutH / 100,
    inGodown: inGodownH / 100,
    avgRate,
    stockValue: lineValue(inGodownH / 100, avgRate),
    status: params.minStock > 0 && inGodownH < hundredths(params.minStock) ? "LOW" : "OK",
  };
}

/** Quantity free to send out. When editing a Stock Out, pass its own old quantity as `excludeOutQty`. */
export function availableToSend(params: { totalIn: number; totalOut: number; excludeOutQty?: number }): number {
  return (hundredths(params.totalIn) - (hundredths(params.totalOut) - hundredths(params.excludeOutQty ?? 0))) / 100;
}

/** Error text when a Stock Out is more than the godown holds, else null. */
export function checkStockOut(available: number, qty: number, unit: string): string | null {
  if (hundredths(qty) > hundredths(available)) {
    return `Only ${available} ${unit} in the godown, you can't send ${qty}.`;
  }
  return null;
}

/**
 * Changing or removing a Stock In must not leave less stock in than has already
 * gone out. `removeQty` is the old quantity, `addQty` the new one (0 for a delete).
 */
export function checkStockInChange(params: { totalIn: number; totalOut: number; removeQty: number; addQty: number; unit: string }): string | null {
  const newTotalInH = hundredths(params.totalIn) - hundredths(params.removeQty) + hundredths(params.addQty);
  if (newTotalInH < hundredths(params.totalOut)) {
    return `${params.totalOut} ${params.unit} has already been sent out, so the stock in can't drop below that.`;
  }
  return null;
}

/** Totals for the "site-wise stock" views: one row per Stock Out, value = qty x the rate it was sent at. */
export type SentRow = { siteId: string; itemId: string; qty: number; rate: number };

export function valueOfSent(rows: readonly SentRow[]): number {
  return rows.reduce((n, r) => n + hundredths(lineValue(r.qty, r.rate)), 0) / 100;
}
