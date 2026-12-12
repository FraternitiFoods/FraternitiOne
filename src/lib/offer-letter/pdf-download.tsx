import type { OfferLetterData } from "./types";
import { pdfFileName } from "./form";

/**
 * Browser-only: builds the PDF from the same <OfferLetterDocument> the preview uses and saves it as a file.
 * The PDF library is loaded on click so list and form pages stay light.
 */
export async function downloadOfferLetterPdf(data: OfferLetterData): Promise<void> {
  const [{ pdf }, { OfferLetterDocument }] = await Promise.all([import("@react-pdf/renderer"), import("./offer-letter-document")]);
  const assets = { letterheadSrc: "/offer-letter/tulsi-letterhead.jpg", footerFontSrc: "/offer-letter/Carlito-Bold.ttf" };
  const blob = await pdf(<OfferLetterDocument data={data} assets={assets} />).toBlob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = pdfFileName(data.fullName);
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
