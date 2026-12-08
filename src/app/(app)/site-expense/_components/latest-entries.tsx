import Link from "next/link";
import { CheckCircle2Icon, CircleIcon, ImageIcon, ImageOffIcon } from "lucide-react";
import { cn } from "cn";
import { formatDateTime } from "@/lib/format";
import type { LatestEntry } from "@/lib/site-expense-overview-data";
import { money } from "./format-money";

/**
 * Latest entries as a stacked list (reads well on a phone, no sideways scroll):
 * what + where on the left, the amount on the right, then a small status line
 * with the approval ticks and whether a bill photo is attached.
 */
export function LatestEntries({
  entries,
  slotCount,
  showSite,
  emptyText = "No entries yet.",
}: {
  entries: LatestEntry[];
  slotCount: number;
  showSite: boolean;
  emptyText?: string;
}) {
  if (entries.length === 0) {
    return <p className="rounded-xl bg-card p-8 text-center text-sm text-muted-foreground ring-1 ring-foreground/10">{emptyText}</p>;
  }
  return (
    <ul className="divide-y divide-foreground/10 overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10">
      {entries.map((e) => {
        const approved = e.ticks > 0;
        return (
          <li key={e.id} className="flex items-start justify-between gap-3 px-4 py-3">
            <div className="min-w-0">
              <div className="truncate text-sm font-medium">{e.particulars}</div>
              <div className="truncate text-xs text-muted-foreground">
                {showSite && (
                  <>
                    <Link href={`/site-expense/sites/${e.siteId}`} className="underline-offset-2 hover:underline">
                      {e.siteName}
                    </Link>
                    {" · "}
                  </>
                )}
                {e.filledBy} · {formatDateTime(e.enteredAt)}
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px]">
                <span className={cn("inline-flex items-center gap-1", approved ? "text-emerald-700 dark:text-emerald-400" : "text-muted-foreground")}>
                  {approved ? <CheckCircle2Icon className="size-3.5" /> : <CircleIcon className="size-3.5" />}
                  {e.ticks}/{slotCount} approved
                </span>
                <span className={cn("inline-flex items-center gap-1", e.hasPhoto ? "text-muted-foreground" : "text-destructive")}>
                  {e.hasPhoto ? <ImageIcon className="size-3.5" /> : <ImageOffIcon className="size-3.5" />}
                  {e.hasPhoto ? "Photo" : "No photo"}
                </span>
              </div>
            </div>
            <div className="shrink-0 text-right text-sm font-semibold tabular-nums">{money(e.amountPaid)}</div>
          </li>
        );
      })}
    </ul>
  );
}
