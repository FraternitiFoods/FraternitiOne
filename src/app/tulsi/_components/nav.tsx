"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";

const MAIN = [
  { href: "/tulsi", label: "Dashboard", title: "Your earnings" },
  { href: "/tulsi/royalty", label: "Royalty", title: "Royalty income" },
  { href: "/tulsi/signups", label: "New signups", title: "New signups" },
  { href: "/tulsi/renewals", label: "Renewals", title: "Renewals" },
  { href: "/tulsi/locations", label: "Locations", title: "Locations" },
  { href: "/tulsi/payouts", label: "Payouts", title: "Payouts" },
  { href: "/tulsi/projections", label: "Projections", title: "Projection" },
  { href: "/tulsi/settings", label: "Settings", title: "Settings" },
];

function isActive(pathname: string, href: string) {
  return href === "/tulsi" ? pathname === "/tulsi" : pathname === href || pathname.startsWith(href + "/");
}

export function Sidebar() {
  const pathname = usePathname();
  return (
    <aside className="hidden w-[166px] shrink-0 flex-col bg-(--t-dark) px-3 py-5 md:flex md:sticky md:top-0 md:h-screen">
      <Image src="/tulsi/logo.png" alt="Tulsi" width={84} height={84} className="mx-auto mb-7 rounded-full" priority />
      <nav className="flex flex-col gap-1.5">
        {MAIN.map((n) => (
          <Link
            key={n.href}
            href={n.href}
            className={`rounded-lg px-3 py-2.5 text-[13px] font-bold ${isActive(pathname, n.href) ? "bg-(--t-gold) text-(--t-dark)" : "text-white hover:bg-white/10"}`}
          >
            {n.label}
          </Link>
        ))}
      </nav>
    </aside>
  );
}

export function MobileHeader() {
  const pathname = usePathname();
  const hit = [...MAIN].reverse().find((n) => isActive(pathname, n.href));
  return (
    <header className="flex items-center gap-3 bg-(--t-dark) px-4 py-3 text-white md:hidden">
      <Image src="/tulsi/logo.png" alt="Tulsi" width={40} height={40} className="rounded-full" />
      <span className="t-display text-[18px]">{hit?.title ?? "Tulsi Earnings"}</span>
    </header>
  );
}

const BOTTOM = [
  { href: "/tulsi", label: "Home" },
  { href: "/tulsi/locations", label: "Locations" },
  { href: "/tulsi/payouts", label: "Payouts" },
];
const MORE = MAIN.filter((n) => ["Royalty", "New signups", "Renewals", "Projections", "Settings"].includes(n.label));

export function BottomNav() {
  const pathname = usePathname();
  const moreActive = MORE.some((n) => isActive(pathname, n.href));
  return (
    <nav className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-4 border-t border-(--t-line) bg-(--t-card) text-[12px] font-bold md:hidden">
      {BOTTOM.map((n) => (
        <Link key={n.href} href={n.href} className={`py-3.5 text-center ${isActive(pathname, n.href) ? "bg-(--t-pale)" : ""}`}>
          {n.label}
        </Link>
      ))}
      <details className={`group relative ${moreActive ? "bg-(--t-pale)" : ""}`}>
        <summary className="cursor-pointer list-none py-3.5 text-center">More</summary>
        <div className="absolute bottom-full right-0 mb-px w-48 rounded-t-xl border border-(--t-line) bg-(--t-card) py-1 shadow-lg">
          {MORE.map((n) => (
            <Link key={n.href} href={n.href} className="block px-4 py-3 text-[13px]">
              {n.label}
            </Link>
          ))}
        </div>
      </details>
    </nav>
  );
}
