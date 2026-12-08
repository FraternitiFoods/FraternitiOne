import Link from "next/link";
import { cn } from "cn";

export type SiteTabKey = "ledger" | "budget" | "contracts" | "stock";

/**
 * Second-level tabs on a site's page (handoff section 8): Ledger, Budget,
 * Contracts, Stock sent. Everything except the Ledger sums entries of the
 * whole site, so those tabs are only offered to roles that see every entry.
 */
export function SiteTabs({ siteId, active, showAll }: { siteId: string; active: SiteTabKey; showAll: boolean }) {
  const base = `/site-expense/sites/${siteId}`;
  const tabs: { key: SiteTabKey; label: string; href: string }[] = [
    { key: "ledger", label: "Ledger", href: base },
    ...(showAll
      ? [
          { key: "budget" as const, label: "Budget", href: `${base}/budget` },
          { key: "contracts" as const, label: "Contracts", href: `${base}/contracts` },
          { key: "stock" as const, label: "Stock sent", href: `${base}/stock` },
        ]
      : []),
  ];
  return (
    <div className="flex flex-wrap gap-1">
      {tabs.map((t) => (
        <Link
          key={t.key}
          href={t.href}
          className={cn(
            "rounded-lg px-3 py-1.5 text-sm transition-colors",
            t.key === active ? "bg-foreground text-background font-medium" : "text-muted-foreground hover:bg-foreground/5 hover:text-foreground"
          )}
        >
          {t.label}
        </Link>
      ))}
    </div>
  );
}
