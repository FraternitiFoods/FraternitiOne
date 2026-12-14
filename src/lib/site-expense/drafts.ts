import { applyPayerRule } from "./entry-rules";
import { round2 } from "./money";
import type { EntrySource, PayType, TokenSection } from "./types";

/** A new entry about to be written. Built by pure code, saved by the service layer. */
export type EntryDraft = {
  siteId: string | null;
  isAdvance: boolean;
  date: string;
  particulars: string;
  amountPaid: number;
  amountReceived: number | null;
  categoryId: string | null;
  categoryText: string;
  originalCategory: string;
  source: EntrySource;
  payer: string | null;
  mode: string | null;
  filledBy: string | null;
  details: string | null;
  vendorText: string | null;
  taxInvoice: boolean | null;
  billReceived: boolean;
  photoLinks: string[];
  payType: PayType | null;
  tokenDate: string | null;
  tokenSection: TokenSection | null;
  contractId: string | null;
  purchaseRef: string | null;
  splitIndex: number;
};

export type CategoryRef = { id: string; name: string; groupName: string };

/** Case-insensitive exact match of a typed / chosen category text to a known category. */
export function resolveCategory(
  text: string,
  categories: readonly CategoryRef[]
): { id: string | null; text: string } {
  const t = text.trim().replace(/\s+/g, " ");
  const hit = categories.find((c) => c.name.trim().toLowerCase() === t.toLowerCase());
  return hit ? { id: hit.id, text: hit.name } : { id: null, text: t };
}

/** Defaults every draft starts from; builders override what they need. */
export function baseDraft(partial: Pick<EntryDraft, "date" | "particulars" | "amountPaid" | "source">): EntryDraft {
  return {
    siteId: null,
    isAdvance: false,
    categoryId: null,
    categoryText: "",
    originalCategory: "",
    amountReceived: null,
    payer: null,
    mode: null,
    filledBy: null,
    details: null,
    vendorText: null,
    taxInvoice: null,
    billReceived: false,
    photoLinks: [],
    payType: null,
    tokenDate: null,
    tokenSection: null,
    contractId: null,
    purchaseRef: null,
    splitIndex: 0,
    ...partial,
  };
}

/** Apply payer rule (5.3) to a draft in place-of: returns a new draft with received + particulars suffix. */
export function withPayerRule(draft: EntryDraft): EntryDraft {
  const r = applyPayerRule({ payer: draft.payer, amountPaid: draft.amountPaid, particulars: draft.particulars });
  return { ...draft, particulars: r.particulars, amountReceived: r.amountReceived };
}

export type PurchaseEntryInput = {
  siteId: string;
  date: string;
  item: string;
  categoryId: string | null;
  categoryText: string;
  total: number;
  settled: number;
  paidBy: "OFFICE" | "CONTRACTOR" | "OTHER";
  contractorName: string | null;
  filledBy: string | null;
  note: string | null;
  proofLinks: string[];
  ref: string;
  source: "PURCHASE" | "OFFICE_FORM";
  token: { payType: PayType; section: TokenSection; tokenDate: string } | null;
};

const PAID_BY_LABEL = { OFFICE: "Office", CONTRACTOR: "Contractor", OTHER: "Other" } as const;

/** The site entry a (non-covered) purchase creates. Received = settled (NOT the payer rule's "= paid"). */
export function purchaseEntryDraft(p: PurchaseEntryInput): EntryDraft {
  const payer = PAID_BY_LABEL[p.paidBy];
  const cat = p.categoryText || p.item;
  const base = [cat, p.categoryText ? p.item : "", p.paidBy === "CONTRACTOR" ? (p.contractorName ?? "") : ""]
    .filter((x) => x.trim() !== "")
    .join(" - ");
  const payerRule = applyPayerRule({ payer, amountPaid: p.total, particulars: base });
  return {
    ...baseDraft({ date: p.date, particulars: payerRule.particulars, amountPaid: round2(p.total), source: p.source }),
    siteId: p.siteId,
    amountReceived: round2(p.settled),
    categoryId: p.categoryId,
    categoryText: cat,
    originalCategory: cat,
    payer,
    mode: "OTHER",
    filledBy: p.filledBy,
    details: [
      `Office/Contractor purchase ${p.ref}`,
      `Item: ${p.item}`,
      `Total: ${p.total}`,
      `Paid by: ${payer}`,
      `Settled: ${p.settled}`,
      `Payable: ${round2(p.total - p.settled)}`,
      p.note ?? "",
    ]
      .filter((x) => x !== "")
      .join(" | "),
    photoLinks: p.proofLinks,
    purchaseRef: p.ref,
    payType: p.token?.payType ?? null,
    tokenDate: p.token?.tokenDate ?? null,
    tokenSection: p.token?.section ?? null,
    // Deliberately no contractId: a purchase is kept on the purchase register for reference but does
    // not count in the contract's Paid (the sheet did the same; it is outside the agreed price).
  };
}
