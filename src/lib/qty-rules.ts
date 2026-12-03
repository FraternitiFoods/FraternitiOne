import { vKey } from "@/lib/site-ids";

/**
 * Category-specific qty entry rules copied from the sheet (Code.js
 * applyExtraQty_ / applySizeQty_). Pure functions; the Server Actions in
 * site-boq/items/actions.ts call them when a qty / remark is saved.
 */

/** Categories that get extra qty on entry: key = vKey(category name), value = percent. (Sheet EXTRA_QTY_PCT: only Tiles, 10%.) */
const EXTRA_QTY_PCT_BY_CATEGORY: Record<string, number> = { tiles: 10 };

/** Categories whose Remark/Size ("58*141") is turned into a qty in sq ft (Sheet SIZE_QTY_TABS). */
const SIZE_QTY_CATEGORIES: ReadonlySet<string> = new Set(["wallpaper decor", "photo frames"]);

const SIZE_QTY_DIV = 144; // 1 sq ft = 144 sq inch

export function extraQtyPercent(categoryName: string): number {
  return EXTRA_QTY_PCT_BY_CATEGORY[vKey(categoryName)] ?? 0;
}

export function usesSizeQty(categoryName: string): boolean {
  return SIZE_QTY_CATEGORIES.has(vKey(categoryName));
}

/**
 * Tiles: the qty typed is the base qty; the stored qty is base + 10%, rounded
 * to 2 places. The remark records the base unless the user already wrote a
 * different remark (a remark that doesn't start with "Base qty:" is kept).
 * A zero / non-finite qty is stored as typed.
 */
export function applyExtraQty(
  categoryName: string,
  typedQty: number,
  currentRemark: string | null
): { qty: number; remarkSize: string | null } {
  const pct = extraQtyPercent(categoryName);
  if (!pct || !Number.isFinite(typedQty) || typedQty === 0) return { qty: typedQty, remarkSize: currentRemark };
  const qty = Math.round(typedQty * (1 + pct / 100) * 100) / 100;
  const cur = (currentRemark ?? "").trim();
  const remarkSize = cur === "" || cur.startsWith("Base qty:") ? `Base qty: ${typedQty} (+${pct}% = ${qty})` : currentRemark;
  return { qty, remarkSize };
}

const SIZE_RE = /^\s*(\d+(?:[.,]\d+)?)\s*(?:[x×*]|\bby\b)\s*(\d+(?:[.,]\d+)?)((?:\s*[x×*]\s*\d+(?:[.,]\d+)?)*)(?![\d.,])/i;

/**
 * "58*141" (also 58x141, 58 X 141, 58×141) -> 58 x 141 / 144 sq ft, rounded to a
 * whole number (never below 1 for a non-zero size). A trailing "*2" / "x3"
 * multiplies the area. Anything after the size (e.g. "58*141 arch") is
 * ignored. Returns null if the remark doesn't start with a size.
 */
export function sizeToQty(remark: string | null): number | null {
  const m = SIZE_RE.exec(remark ?? "");
  if (!m) return null;
  let mult = 1;
  (m[3] ?? "").replace(/\d+(?:[.,]\d+)?/g, (t) => {
    mult *= parseFloat(t.replace(",", "."));
    return t;
  });
  const area = (parseFloat(m[1].replace(",", ".")) * parseFloat(m[2].replace(",", "."))) / SIZE_QTY_DIV * mult;
  let qty = Math.round(area);
  if (!Number.isFinite(qty)) return null;
  if (qty < 1 && area > 0) qty = 1;
  return qty;
}
