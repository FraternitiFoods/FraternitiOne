import { formatLetterDate } from "./format";
import type { OfferLetterData } from "./types";

/**
 * One-way copy of offer letters into a Google Sheet (docs/offer-letter/offer-letter-sheet-receiver.gs
 * receives it and keeps one row per letter id). Pure row builder; the only I/O is `pushOfferLettersToSheet`.
 */

export type SheetLetter = {
  id: string;
  data: OfferLetterData;
  createdByName: string;
  sentTo: string | null;
  sentByName: string | null;
  sentAt: Date | null;
};

/** Column order must match HEADERS in the receiver script. The id is last and is the row's key. */
export function offerSheetRow(l: SheetLetter): (string | number)[] {
  const d = l.data;
  return [
    formatLetterDate(d.letterDate),
    d.fullName,
    d.positionType === "CHEF" ? "Chef" : d.positionName,
    d.city,
    formatLetterDate(d.reportingDate),
    formatLetterDate(d.acceptBy),
    d.salary,
    d.company,
    d.reportingTo.join(", "),
    d.footerAddress,
    l.createdByName,
    l.sentTo ?? "",
    l.sentAt ? l.sentAt.toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }) : "",
    l.sentByName ?? "",
    l.id,
  ];
}

export function offerSheetConfigured(): boolean {
  return Boolean(process.env.OFFER_SHEET_WEBHOOK_URL && process.env.OFFER_SHEET_WEBHOOK_SECRET);
}

/** POSTs rows to the Apps Script web app. Throws if Google or the script says no. */
export async function pushOfferLettersToSheet(rows: (string | number)[][]): Promise<void> {
  const url = process.env.OFFER_SHEET_WEBHOOK_URL;
  const secret = process.env.OFFER_SHEET_WEBHOOK_SECRET;
  if (!url || !secret) throw new Error("OFFER_SHEET_WEBHOOK_URL / OFFER_SHEET_WEBHOOK_SECRET not configured");

  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify({ secret, rows }),
    redirect: "follow",
    signal: AbortSignal.timeout(25_000),
  });
  const text = await res.text();
  let ok = false;
  try {
    ok = (JSON.parse(text) as { ok?: boolean }).ok === true;
  } catch {
    // not JSON: probably a Google login/error page
  }
  if (!res.ok || !ok) throw new Error(`Offer letter sheet rejected the push (HTTP ${res.status})`);
}
