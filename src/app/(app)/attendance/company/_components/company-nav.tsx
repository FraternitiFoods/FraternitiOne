"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "cn";
import { COMPANY_ATTENDANCE_PATH, MY_ATTENDANCE_PATH } from "@/lib/role-access";

type Tab = { href: string; label: string; adminOnly?: boolean; badge?: "review" | "leave" };
const TABS: Tab[] = [
  { href: "", label: "Today" },
  { href: "/live", label: "Live Map" },
  { href: "/review", label: "Review", badge: "review" },
  { href: "/month", label: "Month" },
  { href: "/leave", label: "Leave", badge: "leave" },
  { href: "/employees", label: "Employees", adminOnly: true },
  { href: "/offices", label: "Offices", adminOnly: true },
  { href: "/locations", label: "Other Locations", adminOnly: true },
  { href: "/settings", label: "Settings", adminOnly: true },
];

export function CompanyNav({ canEdit, showSelf, review, leave }: { canEdit: boolean; showSelf: boolean; review: number; leave: number }) {
  const path = usePathname();
  const counts = { review, leave };
  return (
    <nav aria-label="Company attendance" className="mt-3 flex gap-5 overflow-x-auto">
      {TABS.filter((t) => canEdit || !t.adminOnly).map((t) => {
        const href = COMPANY_ATTENDANCE_PATH + t.href;
        const on = path === href;
        const count = t.badge ? counts[t.badge] : 0;
        return (
          <Link key={href} href={href} aria-current={on ? "page" : undefined} className={cn("shrink-0 border-b-2 pb-2.5 text-sm transition-colors", on ? "border-primary font-semibold text-primary" : "border-transparent text-muted-foreground hover:text-foreground")}>
            {t.label}
            {count > 0 && <span className="ml-1.5 rounded-full bg-primary px-1.5 text-[10px] font-semibold text-primary-foreground">{count}</span>}
          </Link>
        );
      })}
      {showSelf && <Link href={MY_ATTENDANCE_PATH} className="shrink-0 border-b-2 border-transparent pb-2.5 text-sm text-muted-foreground hover:text-foreground">My attendance</Link>}
    </nav>
  );
}
