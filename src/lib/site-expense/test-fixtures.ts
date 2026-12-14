import type { EntryLite } from "./types";

let seq = 0;

/** A live, unapproved site entry with sensible defaults. Tests override what matters. */
export function makeEntry(over: Partial<EntryLite> = {}): EntryLite {
  seq += 1;
  return {
    id: `e${seq}`,
    siteId: "s1",
    isAdvance: false,
    date: "2026-12-05",
    particulars: "Paint Material - Asian",
    amountPaid: 1000,
    amountReceived: null,
    categoryId: "c-paint",
    categoryText: "Paint Material",
    source: "SITE_FORM",
    payer: "Site Supervisor",
    mode: "UPI",
    filledBy: "Ravi",
    taxInvoice: null,
    payType: null,
    tokenDate: null,
    tokenSection: null,
    tokenPaid: 0,
    contractId: null,
    purchaseRef: null,
    ticks: [],
    createdAt: "2026-12-05T06:00:00.000Z",
    deleted: false,
    ...over,
  };
}

export const tick = (slot: "YASH" | "KARAN" | "ROHIT" = "YASH") => ({ slot, byName: "Admin", at: "2026-12-05T07:00:00.000Z" });
