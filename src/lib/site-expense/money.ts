/**
 * Money helpers for Site Expense. All arithmetic is done in whole paise
 * (integers) so sums and splits never drift by floating-point dust.
 */

/** Anything we may get for an amount: a number, a string from a form, or a Prisma Decimal. */
export type MoneyLike = number | string | { toString(): string } | null | undefined;

export function toPaise(value: MoneyLike): number {
  if (value === null || value === undefined || value === "") return 0;
  const n = typeof value === "number" ? value : Number(String(value));
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 100);
}

export function fromPaise(paise: number): number {
  return paise / 100;
}

/** Round a rupee amount to 2 decimals via paise. */
export function round2(value: MoneyLike): number {
  return fromPaise(toPaise(value));
}

/**
 * Parse an amount typed into a form: strips "Rs", "Rs.", "INR", the rupee sign,
 * commas, "/-" and spaces ("Rs. 1,250/-" -> 1250). Returns null for anything that
 * is not a plain non-negative number afterwards.
 */
export function parseAmount(raw: unknown): number | null {
  if (typeof raw === "number") return Number.isFinite(raw) && raw >= 0 ? round2(raw) : null;
  if (typeof raw !== "string") return null;
  const cleaned = raw.replace(/rs\.?|inr|₹|,|\/-|\s/gi, "");
  if (cleaned === "" || !/^\d+(\.\d+)?$/.test(cleaned)) return null;
  return round2(Number(cleaned));
}

/**
 * Split `total` over `weights` (all > 0) in proportion; each share is rounded to
 * paise and the LAST share absorbs the rounding difference, so the shares always
 * add up to exactly `total`.
 */
export function splitByWeights(total: number, weights: readonly number[]): number[] {
  if (weights.length === 0) return [];
  const den = weights.reduce((a, b) => a + b, 0);
  if (!(den > 0)) throw new Error("splitByWeights: weights must add up to more than 0");
  const totalPaise = toPaise(total);
  const shares = weights.map((w) => Math.round((totalPaise * w) / den));
  const used = shares.slice(0, -1).reduce((a, b) => a + b, 0);
  shares[shares.length - 1] = totalPaise - used;
  return shares.map(fromPaise);
}

export function sumPaise(values: readonly MoneyLike[]): number {
  return values.reduce<number>((acc, v) => acc + toPaise(v), 0);
}

/** 1234567.5 -> "₹12,34,567.50" (Indian grouping). Pass decimals: 0 for whole rupees. */
export function formatInr(value: MoneyLike, decimals = 2): string {
  const n = typeof value === "number" ? value : Number(value ?? 0);
  const safe = Number.isFinite(n) ? n : 0;
  return (
    "₹" +
    safe.toLocaleString("en-IN", { minimumFractionDigits: decimals, maximumFractionDigits: decimals })
  );
}
