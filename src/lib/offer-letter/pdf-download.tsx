import type { OfferLetterData } from "./types";
import { pdfFileName } from "./form";

/**
 * Browser-only: builds the PDF from the same <OfferLetterDocument> the preview uses and saves it as a file.
 * The PDF library is loaded on click so list and form pages stay light.
 */
export async function buildOfferLetterPdfBlob(data: OfferLetterData): Promise<Blob> {
  const [{ pdf }, { OfferLetterDocument }] = await Promise.all([import("@react-pdf/renderer"), import("./offer-letter-document")]);
  const assets = { letterheadSrc: "/offer-letter/tulsi-letterhead.jpg", footerFontSrc: "/offer-letter/Carlito-Bold.ttf" };
  return pdf(<OfferLetterDocument data={data} assets={assets} />).toBlob();
}

/** Same PDF as base64 text (for sending to a Server Action). */
export async function buildOfferLetterPdfBase64(data: OfferLetterData): Promise<string> {
  const bytes = new Uint8Array(await (await buildOfferLetterPdfBlob(data)).arrayBuffer());
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

export async function downloadOfferLetterPdf(data: OfferLetterData): Promise<void> {
  const blob = await buildOfferLetterPdfBlob(data);
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = pdfFileName(data.fullName);
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
