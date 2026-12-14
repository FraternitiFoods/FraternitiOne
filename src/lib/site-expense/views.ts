/** Plain, client-safe shapes that pages hand to client components (no Prisma types, no Dates, no Decimals). */
import type { PayType, TokenSection, Tick, EntrySource } from "./types";

export type CategoryOption = { id: string; name: string; groupName: string };
export type SiteOption = { id: string; name: string };

export type EntryView = {
  id: string;
  siteId: string | null;
  siteName: string;
  isAdvance: boolean;
  date: string;
  particulars: string;
  amountPaid: number;
  amountReceived: number | null;
  categoryId: string | null;
  categoryText: string;
  source: EntrySource;
  payer: string | null;
  mode: string | null;
  filledBy: string | null;
  details: string | null;
  vendorText: string | null;
  taxInvoice: boolean | null;
  photoLinks: string[];
  billReceived: boolean;
  filedPrinted: boolean;
  trackingId: string | null;
  payType: PayType | null;
  tokenDate: string | null;
  tokenSection: TokenSection | null;
  tokenPaid: number;
  contractId: string | null;
  contractLabel: string | null;
  purchaseRef: string | null;
  ticks: Tick[];
  proofs: { id: string; fileName: string }[];
  createdAt: string;
  /** Date / particulars / amount are locked on every entry; godown entries are also deleted from Godown. */
  fromGodown: boolean;
};
