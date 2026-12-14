"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { cn } from "cn";

const TABS = [
  { href: "/site-expense", label: "Dashboard", exact: true },
  { href: "/site-expense/desk", label: "Entry desk" },
  { href: "/site-expense/token", label: "Tokens" },
  { href: "/site-expense/sites", label: "Site ledger", site: true },
  { href: "/site-expense/budget", label: "Site budget", site: true },
  { href: "/site-expense/godown", label: "Godown" },
  { href: "/site-expense/contracts", label: "Contracts & purchases" },
  { href: "/site-expense/setup", label: "New site & category" },
  { href: "/site-expense/health", label: "Data health" },
];

/** Module tabs. The chosen site travels with you between the site pages. */
export function ModuleNav({ badges }: { badges: Record<string, number> }) {
  const path = usePathname();
  const site = useSearchParams().get("site");
  return (
    <nav aria-label="Site Expense" className="mb-5 flex gap-1 overflow-x-auto border-b border-border pb-2">
      {TABS.map((t) => {
        const on = t.exact ? path === t.href : path === t.href || path.startsWith(`${t.href}/`);
        const n = badges[t.href] ?? 0;
        return (
          <Link
            key={t.href}
            href={t.site && site ? `${t.href}?site=${site}` : t.href}
            aria-current={on ? "page" : undefined}
            className={cn("shrink-0 rounded-lg px-3 py-1.5 text-sm transition-colors", on ? "bg-primary text-primary-foreground font-medium" : "text-muted-foreground hover:bg-muted hover:text-foreground")}
          >
            {t.label}
            {n > 0 && <span className="ml-1.5 rounded-full bg-destructive px-1.5 text-[10px] font-semibold text-white">{n}</span>}
          </Link>
        );
      })}
    </nav>
  );
}
