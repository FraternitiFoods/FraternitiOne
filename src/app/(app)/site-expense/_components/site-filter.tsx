"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { Loader2Icon } from "lucide-react";

/** "Select site": switches the site-specific blocks of the Overview. Changing it reloads the page with ?site=. */
export function SiteFilter({ sites, selectedId }: { sites: { id: string; name: string }[]; selectedId: string | null }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  return (
    <div className="flex flex-wrap items-center gap-3">
      <label htmlFor="overview-site" className="text-sm font-medium">
        Select site
      </label>
      <select
        id="overview-site"
        value={selectedId ?? ""}
        onChange={(e) => {
          const next = e.target.value;
          startTransition(() => router.push(next ? `/site-expense?site=${encodeURIComponent(next)}` : "/site-expense"));
        }}
        className="h-9 min-w-48 rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
      >
        <option value="">All sites (company-wide)</option>
        {sites.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
      </select>
      {pending && <Loader2Icon className="size-4 animate-spin text-muted-foreground" aria-label="Loading" />}
    </div>
  );
}
