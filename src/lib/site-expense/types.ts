/**
 * Plain-data shapes the Site Expense calculations work on. The data layer
 * converts Prisma rows into these (Decimal -> number rupees, Date -> "yyyy-mm-dd"),
 * so every rule can be unit-tested without a database.
 */

export type PayType = "A" | "B" | "P";
export type TokenSection = "SITE" | "VENDOR_CONTRACTOR" | "OTHER_MISC";
export type ApproverSlot = "YASH" | "KARAN" | "ROHIT";
export type EntrySource =
  | "SITE_FORM"
  | "VENDOR_FORM"
  | "OFFICE_FORM"
  | "PETTY_FORM"
  | "MANUAL"
  | "GODOWN"
  | "PURCHASE"
  | "ADVANCE_ADJUST";

export const PAY_TYPES: readonly PayType[] = ["A", "B", "P"];
export const TOKEN_SECTIONS: readonly TokenSection[] = ["SITE", "VENDOR_CONTRACTOR", "OTHER_MISC"];
export const TOKEN_SECTION_LABEL: Record<TokenSection, string> = {
  SITE: "Site",
  VENDOR_CONTRACTOR: "Vendor / Contractor",
  OTHER_MISC: "Other / Misc",
};
export const APPROVER_SLOTS: readonly ApproverSlot[] = ["YASH", "KARAN", "ROHIT"];
export const APPROVER_LABEL: Record<ApproverSlot, string> = {
  YASH: "Yash",
  KARAN: "Karan Sir",
  ROHIT: "Rohit Sir",
};

export type Tick = { slot: ApproverSlot; byName: string; at: string };

export type EntryLite = {
  id: string;
  siteId: string | null;
  isAdvance: boolean;
  /** "yyyy-mm-dd" */
  date: string;
  particulars: string;
  amountPaid: number;
  /** null = reimbursement pending */
  amountReceived: number | null;
  categoryId: string | null;
  categoryText: string;
  source: EntrySource;
  payer: string | null;
  mode: string | null;
  filledBy: string | null;
  taxInvoice: boolean | null;
  payType: PayType | null;
  tokenDate: string | null;
  tokenSection: TokenSection | null;
  tokenPaid: number;
  contractId: string | null;
  purchaseRef: string | null;
  ticks: readonly Tick[];
  /** ISO instant the entry was made */
  createdAt: string;
  deleted: boolean;
};
