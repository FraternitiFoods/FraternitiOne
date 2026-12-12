"use client";

import { useEffect } from "react";
import { usePDF } from "@react-pdf/renderer";
import { OfferLetterDocument, type OfferLetterAssets } from "@/lib/offer-letter/offer-letter-document";
import type { OfferLetterData } from "@/lib/offer-letter/types";

/** In the browser the letterhead and font are plain URLs under /public. */
export const BROWSER_ASSETS: OfferLetterAssets = {
  letterheadSrc: "/offer-letter/tulsi-letterhead.jpg",
  footerFontSrc: "/offer-letter/Carlito-Bold.ttf",
};

/**
 * Live preview: renders the SAME <OfferLetterDocument> that the download uses, and shows the PDF it makes.
 * `data` should already be debounced by the caller.
 */
export function LetterPreview({ data }: { data: OfferLetterData }) {
  const [instance, update] = usePDF({ document: <OfferLetterDocument data={data} assets={BROWSER_ASSETS} /> });

  useEffect(() => {
    update(<OfferLetterDocument data={data} assets={BROWSER_ASSETS} />);
  }, [data, update]);

  return (
    <div className="aspect-[595.44/841.92] w-full overflow-hidden rounded-lg bg-white ring-1 ring-foreground/10">
      {instance.error ? (
        <p className="p-6 text-base text-destructive">The preview could not be drawn. Please refresh the page and try again.</p>
      ) : instance.url ? (
        <iframe title="Offer letter preview" src={`${instance.url}#toolbar=0&navpanes=0&view=FitH`} className="size-full border-0" />
      ) : (
        <p className="p-6 text-base text-muted-foreground">Preparing the letter…</p>
      )}
    </div>
  );
}
