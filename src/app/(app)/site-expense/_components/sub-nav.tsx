import Link from "next/link";
import { cn } from "cn";

/** Handoff section 5: one tab per page of the module. */
const TABS = [
  { key: "overview", label: "Overview", href: "/site-expense" },
  { key: "new", label: "New Expense", href: "/site-expense/new" },
  { key: "entry-desk", label: "Entry Desk", href: "/site-expense/entry-desk" },
  { key: "sites", label: "Sites", href: "/site-expense/sites" },
  { key: "token", label: "Token", href: "/site-expense/token" },
  { key: "contracts", label: "Contracts", href: "/site-expense/contracts" },
  { key: "godown", label: "Godown", href: "/site-expense/godown" },
  { key: "reports", label: "Reports", href: "/site-expense/reports" },
  { key: "settings", label: "Settings", href: "/site-expense/settings" },
] as const;

export type SiteExpenseTabKey = (typeof TABS)[number]["key"];

export function SiteExpenseSubNav({ active }: { active: SiteExpenseTabKey }) {
  return (
    <nav aria-label="Site Expense sections" className="flex gap-1 overflow-x-auto border-b border-foreground/10 pb-2">
      {TABS.map((tab) => (
        <Link
          key={tab.key}
          href={tab.href}
          aria-current={tab.key === active ? "page" : undefined}
          className={cn(
            "shrink-0 rounded-lg px-3 py-1.5 text-sm transition-colors",
            tab.key === active
              ? "bg-foreground/10 font-medium text-foreground"
              : "text-muted-foreground hover:bg-foreground/5 hover:text-foreground"
          )}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}
