"use client";

import { useMemo, useState } from "react";
import { buildPie, donutSegmentPath, type PieItem } from "@/lib/pie-chart";
import { cn } from "cn";

/** SVG viewBox is 0..100; the donut is drawn in these units and scaled to `size` px. */
const C = 50;
const OUTER = 44;
const INNER = 28;
const HOVER_GROW = 3;

/** 12.4 / 3.2 / "<0.1" — one decimal only where it matters, so small slices don't all read "0%". */
function fmtPct(fraction: number): string {
  const p = fraction * 100;
  if (p <= 0) return "0%";
  if (p < 0.1) return "<0.1%";
  if (p >= 10) return `${Math.round(p)}%`;
  return `${Math.round(p * 10) / 10}%`;
}

type PieChartProps = {
  items: PieItem[];
  /** Big text in the hole when nothing is hovered, e.g. "75%". */
  centerValue: string;
  /** Small text under it, e.g. "complete". */
  centerLabel: string;
  /** Screen-reader summary of the whole chart. */
  ariaLabel: string;
  /** Diameter in px. */
  size?: number;
  /** "full" lists each slice's description (site page); "compact" is label + count only (home cards). */
  legend?: "full" | "compact";
  /** Slices become keyboard-focusable. Turn off when the chart sits inside a link (no nested interactive elements). */
  focusable?: boolean;
  className?: string;
};

/**
 * Hoverable donut. Hover (or focus / tap) a slice or a legend row and both
 * highlight together; the hole shows that slice's numbers. Pure SVG — no chart
 * library. Geometry/edge cases live in src/lib/pie-chart.ts.
 */
export function PieChart({
  items,
  centerValue,
  centerLabel,
  ariaLabel,
  size = 160,
  legend = "compact",
  focusable = true,
  className,
}: PieChartProps) {
  const model = useMemo(() => buildPie(items), [items]);
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const active = model.slices.find((s) => s.key === activeKey) ?? null;

  const hoverProps = (key: string) => ({
    onPointerEnter: () => setActiveKey(key),
    onPointerLeave: () => setActiveKey((cur) => (cur === key ? null : cur)),
    // Touch: pointerleave fires on release, so a tap re-selects here and stays until another tap.
    onClick: () => setActiveKey(key),
  });

  return (
    <div
      className={cn(
        legend === "full" ? "flex flex-col items-center gap-5 sm:flex-row sm:items-start" : "flex flex-col items-center gap-3",
        className
      )}
    >
      <div className="relative shrink-0" style={{ width: size, height: size }}>
        <svg
          viewBox="0 0 100 100"
          width={size}
          height={size}
          role={focusable ? "group" : "img"}
          aria-label={ariaLabel}
          className="block"
        >
          {/* Track: shows a full empty ring when there is nothing to plot (0 applicable steps). */}
          <path
            d={donutSegmentPath(C, C, OUTER, INNER, 0, 360)}
            fillRule="evenodd"
            style={{ fill: "var(--muted)" }}
            onClick={() => setActiveKey(null)}
          />
          {model.slices.map((s) => {
            if (s.fraction <= 0) return null;
            const isActive = s.key === activeKey;
            const dimmed = activeKey !== null && !isActive;
            const text = `${s.label}: ${s.value} steps, ${fmtPct(s.fraction)}${s.description ? `. ${s.description}` : ""}`;
            return (
              <path
                key={s.key}
                d={donutSegmentPath(C, C, isActive ? OUTER + HOVER_GROW : OUTER, INNER, s.startAngle, s.endAngle)}
                fillRule="evenodd"
                style={{ fill: s.color, stroke: "var(--card)", strokeWidth: 0.6 }}
                className={cn("cursor-pointer transition-opacity motion-reduce:transition-none", dimmed ? "opacity-40" : "opacity-100")}
                {...(focusable
                  ? { tabIndex: 0, role: "img", "aria-label": text, onFocus: () => setActiveKey(s.key), onBlur: () => setActiveKey((cur) => (cur === s.key ? null : cur)) }
                  : {})}
                {...hoverProps(s.key)}
              >
                {/* Native tooltip as a fallback (long-press on some devices). */}
                <title>{text}</title>
              </path>
            );
          })}
        </svg>

        {/* Hole text. pointer-events-none so it never blocks the slices under it. */}
        <div
          className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center leading-tight"
          aria-hidden="true"
        >
          {active ? (
            <>
              <span className="max-w-[58%] truncate font-semibold" style={{ fontSize: Math.max(11, size * 0.085) }}>
                {active.label}
              </span>
              <span className="text-muted-foreground" style={{ fontSize: Math.max(10, size * 0.07) }}>
                {active.value} {active.value === 1 ? "step" : "steps"} · {fmtPct(active.fraction)}
              </span>
            </>
          ) : (
            <>
              <span className="font-semibold" style={{ fontSize: Math.max(14, size * 0.17) }}>
                {centerValue}
              </span>
              <span className="text-muted-foreground" style={{ fontSize: Math.max(10, size * 0.07) }}>
                {centerLabel}
              </span>
            </>
          )}
        </div>
      </div>

      <ul
        className={cn("w-full min-w-0", legend === "full" ? "grid flex-1 grid-cols-1 gap-0.5 md:grid-cols-2" : "space-y-0.5")}
        onPointerLeave={() => setActiveKey(null)}
      >
        {model.slices.map((s) => {
          const isActive = s.key === activeKey;
          const empty = s.fraction <= 0;
          return (
            <li
              key={s.key}
              {...hoverProps(s.key)}
              className={cn(
                "flex items-start gap-2 rounded-md px-2 py-1 text-xs transition-colors",
                isActive && "bg-muted",
                empty && "opacity-60"
              )}
            >
              <span
                className="mt-[3px] size-2.5 shrink-0 rounded-full"
                style={{ backgroundColor: s.color }}
                aria-hidden="true"
              />
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="truncate font-medium">{s.label}</span>
                  <span className="shrink-0 tabular-nums text-muted-foreground">
                    {s.value}
                    {legend === "full" && ` · ${fmtPct(s.fraction)}`}
                  </span>
                </div>
                {legend === "full" && s.description && (
                  <p className="text-[11px] leading-snug text-muted-foreground">{s.description}</p>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
