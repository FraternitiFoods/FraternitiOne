"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { downloadOfferLetterPdf } from "@/lib/offer-letter/pdf-download";
import type { OfferLetterData } from "@/lib/offer-letter/types";

/** Re-makes the PDF from the saved fields (same template as the preview). */
export function DownloadButton({ data }: { data: OfferLetterData }) {
  const [busy, setBusy] = useState(false);
  return (
    <Button
      type="button"
      variant="outline"
      className="h-9 px-3 text-sm"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        try {
          await downloadOfferLetterPdf(data);
        } catch {
          toast.error("The PDF could not be made. Please try again.");
        } finally {
          setBusy(false);
        }
      }}
    >
      {busy ? "Making PDF…" : "Download"}
    </Button>
  );
}
