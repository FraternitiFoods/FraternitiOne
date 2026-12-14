import { siteKey } from "./site-match";
import { splitByWeights } from "./money";

/**
 * Vendor / Contractor form with 2+ delivery sites (handoff 5.5): one entry per
 * site. Amounts (Total PO, Received till date, New payment) are split by the
 * quantities typed like "Madurai-6, Ayodhya-9, STOCK IH-7". A "Stock" / "Godown"
 * quantity takes its share but belongs to no site: it gets no entry, only a note.
 * If every ticked site has a quantity the split is by quantity; otherwise it is
 * equal and any stock quantity is ignored. The last share absorbs rounding.
 */

export type SiteQty = { items: { key: string; n: number }[]; stock: number };

/** "Madurai-6, Ayodhya-9, STOCK IH-7" -> { items:[{madurai,6},{ayodhya,9}], stock:7 } */
export function parseSiteQty(text: string | null | undefined): SiteQty {
  const out: SiteQty = { items: [], stock: 0 };
  for (const piece of String(text ?? "").split(/[,;\n]+/)) {
    const t = piece.trim();
    if (!t) continue;
    const m = /^(.*?)[\s:=\-]*(\d+(?:\.\d+)?)\s*$/.exec(t);
    if (!m) continue;
    const name = m[1].trim();
    const n = Number(m[2]);
    if (!(n > 0)) continue;
    if (/^(stock|godown)\b/i.test(name)) out.stock += n;
    else if (name) out.items.push({ key: siteKey(name), n });
  }
  return out;
}

export type VendorAmounts = { total: number; received: number; ask: number };
export type VendorPart = { site: string; amounts: VendorAmounts; weight: number };

export type VendorSplit = {
  parts: VendorPart[];
  /** Share that went to stock / godown (no entry), or null. */
  stock: { qty: number; amounts: VendorAmounts } | null;
  byQty: boolean;
  /** Set when quantities were typed but could not be matched to every site. */
  warning: string | null;
};

export function splitVendorAmounts(input: {
  sites: readonly string[];
  qtyText: string | null | undefined;
  amounts: VendorAmounts;
}): VendorSplit {
  const sites = input.sites;
  const q = parseSiteQty(input.qtyText);

  let weights = sites.map((s) => {
    const k = siteKey(s);
    const hit = q.items.find(
      (it) => it.key === k || (k.length >= 4 && it.key.length >= 4 && (k.includes(it.key) || it.key.includes(k)))
    );
    return hit ? hit.n : 0;
  });
  const byQty = weights.length > 0 && weights.every((w) => w > 0);
  let warning: string | null = null;
  let stockQty = q.stock;
  if (!byQty) {
    if (q.items.length > 0 || q.stock > 0) warning = "Qty site se match nahi hui - barabar baanta (stock ignore).";
    weights = sites.map(() => 1);
    stockQty = 0;
  }
  const all = stockQty > 0 ? [...weights, stockQty] : weights;
  const total = splitByWeights(input.amounts.total, all);
  const received = splitByWeights(input.amounts.received, all);
  const ask = splitByWeights(input.amounts.ask, all);

  const parts: VendorPart[] = sites.map((site, i) => ({
    site,
    weight: weights[i],
    amounts: { total: total[i], received: received[i], ask: ask[i] },
  }));
  const stock =
    stockQty > 0
      ? {
          qty: stockQty,
          amounts: { total: total[all.length - 1], received: received[all.length - 1], ask: ask[all.length - 1] },
        }
      : null;
  return { parts, stock, byQty, warning };
}
