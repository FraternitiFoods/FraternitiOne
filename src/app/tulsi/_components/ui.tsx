import type { ReactNode } from "react";

export function SampleBadge() {
  return (
    <span className="inline-block rounded-full bg-(--t-pale) px-3 py-1.5 text-[11px] font-bold text-[#5b4410]">
      Sample data · Year 5 of base-case plan
    </span>
  );
}

export function PageHeader({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
      <div>
        <h1 className="hidden text-[28px] leading-tight md:block">{title}</h1>
        {subtitle && <p className="mt-1 text-[13px] text-[#4b5a4f]">{subtitle}</p>}
      </div>
      <SampleBadge />
    </div>
  );
}

export function Card({ title, children, className = "" }: { title?: string; children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-2xl border border-(--t-line) bg-(--t-card) p-4 md:p-5 ${className}`}>
      {title && <h2 className="mb-3 text-[17px]">{title}</h2>}
      {children}
    </section>
  );
}

export function Stat({ label, value, note, primary = false }: { label: string; value: string; note?: string; primary?: boolean }) {
  return (
    <div className={`rounded-2xl border p-4 md:p-5 ${primary ? "border-(--t-green) bg-(--t-green) text-white" : "border-(--t-line) bg-(--t-card)"}`}>
      <div className={`text-[12px] font-semibold ${primary ? "text-white/85" : "text-[#3d4a41]"}`}>{label}</div>
      <div className="t-display mt-1.5 text-[26px] leading-tight md:text-[30px]">{value}</div>
      {note && <div className={`mt-1 text-[11px] ${primary ? "text-white/80" : "text-[#5b665e]"}`}>{note}</div>}
    </div>
  );
}

const BADGE: Record<string, string> = {
  green: "bg-[#dcebdd] text-[#1f4a2c]",
  gold: "bg-(--t-pale) text-[#5b4410]",
  red: "bg-[#f6d9d1] text-[#8a2c14]",
};
export function Badge({ tone, children }: { tone: "green" | "gold" | "red"; children: ReactNode }) {
  return <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-bold ${BADGE[tone]}`}>{children}</span>;
}

export function Bar({ pct, color = "var(--t-green)" }: { pct: number; color?: string }) {
  const w = Math.max(0, Math.min(100, pct));
  return (
    <div className="h-2.5 w-full overflow-hidden rounded-full bg-(--t-track)">
      <div className="h-full rounded-full" style={{ width: `${w}%`, background: color }} />
    </div>
  );
}

/** Tables scroll inside their card instead of overflowing the page on phones. */
export function TableWrap({ children }: { children: ReactNode }) {
  return <div className="overflow-x-auto">{children}</div>;
}

export function Grid({ cols, children }: { cols: 2 | 3 | 4; children: ReactNode }) {
  const c = { 2: "md:grid-cols-2", 3: "md:grid-cols-3", 4: "md:grid-cols-2 lg:grid-cols-4" }[cols];
  return <div className={`mb-4 grid grid-cols-1 gap-3 md:gap-4 ${c}`}>{children}</div>;
}
