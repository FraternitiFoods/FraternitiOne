"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

type Tip = { text: string; x: number; y: number; below: boolean };

/**
 * One popup for the whole month table: the cells stay plain server-rendered <td data-tip="...">, so a big month adds no
 * per-cell code. Hover shows it, a tap shows it on a phone. Fixed position, so the scrolling table never cuts it off.
 */
export function MonthTips({ children }: { children: ReactNode }) {
  const [tip, setTip] = useState<Tip | null>(null);
  const cell = useRef<Element | null>(null);

  function show(target: EventTarget) {
    const el = target instanceof Element ? target.closest("[data-tip]") : null;
    if (el === cell.current) return;
    cell.current = el;
    const text = el?.getAttribute("data-tip");
    if (!el || !text) return setTip(null);
    const r = el.getBoundingClientRect();
    // Not enough room above for the place lines: open it under the cell.
    const below = r.top < 40 + text.split("\n").length * 18;
    // Keep it inside the screen when the cell is near the left or right edge.
    setTip({ text, x: Math.min(Math.max(r.left + r.width / 2, 100), window.innerWidth - 100), y: below ? r.bottom + 6 : r.top - 6, below });
  }

  const open = tip !== null;
  useEffect(() => {
    if (!open) return;
    const hide = () => {
      cell.current = null;
      setTip(null);
    };
    window.addEventListener("scroll", hide, true); // true: also the table's own sideways scroll
    return () => window.removeEventListener("scroll", hide, true);
  }, [open]);

  return (
    <div onMouseOver={(e) => show(e.target)} onClick={(e) => show(e.target)} onMouseLeave={() => { cell.current = null; setTip(null); }}>
      {children}
      {tip && (
        <div role="tooltip" style={{ left: tip.x, top: tip.y }} className={`${tip.below ? "" : "-translate-y-full "}pointer-events-none fixed z-50 -translate-x-1/2 rounded-lg bg-foreground px-3 py-2 text-center text-xs whitespace-pre-line text-background shadow-md first-line:text-sm first-line:font-semibold`}>
          {tip.text}
        </div>
      )}
    </div>
  );
}
