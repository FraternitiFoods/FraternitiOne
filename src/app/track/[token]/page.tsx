import type { Metadata } from "next";
import { loadUsableTrackToken } from "@/lib/track-token";
import { formatDate, formatNumber } from "@/lib/format";
import { PublicTrackForm } from "./_components/public-track-form";

// A link is a credential: keep it out of search indexes and out of Referer headers sent to other sites.
export const metadata: Metadata = {
  title: "PO form",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

/**
 * No-login dispatch / receiving form for ONE purchase order (the emailed link
 * replaces the sheet's Google Forms). Shows only what the person filling it
 * needs: PO number, site, vendor, category and the ordered items with qty —
 * no rates, amounts or contact details.
 */
export default async function PublicTrackPage(props: PageProps<"/track/[token]">) {
  const { token } = await props.params;
  const row = await loadUsableTrackToken(token);

  return (
    <div className="flex min-h-screen items-start justify-center bg-muted/30 px-4 py-10">
      <div className="w-full max-w-md space-y-6 rounded-xl bg-card p-6 ring-1 ring-foreground/10">
        {row ? (
          <>
            <div>
              <h1 className="text-lg font-semibold">{row.kind === "DISPATCH" ? "Dispatch details" : "Receiving details"}</h1>
              <p className="text-sm text-muted-foreground">
                {row.po.poNumber} &middot; {formatDate(row.po.poDate)}
              </p>
              <p className="text-sm text-muted-foreground">
                {row.po.vendor.name} &rarr; {row.po.site.name} &middot; {row.po.category.displayName}
              </p>
            </div>
            <details className="rounded-lg bg-muted/50 px-3 py-2 text-sm">
              <summary className="cursor-pointer font-medium">Items on this order ({row.po.lines.length})</summary>
              <ul className="mt-2 space-y-1">
                {row.po.lines.map((l, i) => (
                  <li key={i} className="flex justify-between gap-3">
                    <span>
                      {l.nameSnapshot}
                      {l.remarkSize ? <span className="text-muted-foreground"> ({l.remarkSize})</span> : null}
                    </span>
                    <span className="shrink-0 text-muted-foreground">{formatNumber(Number(l.qty))}</span>
                  </li>
                ))}
              </ul>
            </details>
            <PublicTrackForm token={token} kind={row.kind} />
          </>
        ) : (
          <div>
            <h1 className="text-lg font-semibold">Link invalid or expired</h1>
            <p className="text-sm text-muted-foreground">This link is not valid any more. Please ask for a new one.</p>
          </div>
        )}
      </div>
    </div>
  );
}
