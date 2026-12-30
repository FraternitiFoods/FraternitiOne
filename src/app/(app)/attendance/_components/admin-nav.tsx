"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "cn";

const TABS = [
  { href: "/attendance", label: "Today", exact: true },
  { href: "/attendance/live", label: "Live Map" },
  { href: "/attendance/review", label: "Review", badge: true },
  { href: "/attendance/month", label: "Month" },
  { href: "/attendance/workers-report", label: "Workers" },
  { href: "/attendance/supervisors", label: "Supervisors" },
  { href: "/attendance/sites", label: "Sites" },
  { href: "/attendance/locations", label: "Other Locations" },
  { href: "/attendance/settings", label: "Settings" },
];

export function AdminNav({ pendingReview = 0, showSelf = false }: { pendingReview?: number; showSelf?: boolean }) {
  const path = usePathname();
  const tabs = showSelf ? [...TABS, { href: "/attendance/me", label: "My test" }] : TABS;
  return (
    <nav aria-label="Attendance" className="mb-5 flex gap-1 overflow-x-auto border-b border-border pb-2">
      {tabs.map((t) => {
        const on = t.exact ? path === t.href : path === t.href || path.startsWith(`${t.href}/`);
        return (
          <Link
            key={t.href}
            href={t.href}
            aria-current={on ? "page" : undefined}
            className={cn("shrink-0 rounded-lg px-3 py-1.5 text-sm transition-colors", on ? "bg-primary text-primary-foreground font-medium" : "text-muted-foreground hover:bg-muted hover:text-foreground")}
          >
            {t.label}
            {"badge" in t && t.badge && pendingReview > 0 && <span className="ml-1.5 rounded-full bg-destructive px-1.5 text-[10px] font-semibold text-white">{pendingReview}</span>}
          </Link>
        );
      })}
    </nav>
  );
}
