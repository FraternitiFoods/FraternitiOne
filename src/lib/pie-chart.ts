/**
 * Pure geometry + slice-building for the Dashboard donut charts
 * (src/components/pie-chart.tsx). Kept free of React so the edge cases
 * (empty chart, single 100% slice, zero-value slices) are unit-tested.
 *
 * Percentage rules are NOT computed here — callers pass counts that
 * dashboard-calc.ts already derived, so "Not required" stays excluded.
 */

export type PieItem = {
  key: string;
  label: string;
  /** Non-negative count. Negative / NaN / Infinity are treated as 0. */
  value: number;
  /** Any CSS colour, normally `var(--pie-…)`. */
  color: string;
  /** Second line shown on hover / in the legend. */
  description?: string;
};

export type PieSlice = PieItem & {
  /** value / sum of all values (0 when the chart is empty). */
  fraction: number;
  /** Degrees clockwise from 12 o'clock. */
  startAngle: number;
  endAngle: number;
};

export type PieModel = { total: number; slices: PieSlice[] };

/** Number of distinct stage colours defined in globals.css (--pie-1 … --pie-13). */
export const PIE_PALETTE_SIZE = 13;

function safe(value: number): number {
  return Number.isFinite(value) && value > 0 ? value : 0;
}

/** Lays items out clockwise from 12 o'clock. Zero-value items are kept (legend) but get a zero-width arc. */
export function buildPie(items: PieItem[]): PieModel {
  const total = items.reduce((sum, it) => sum + safe(it.value), 0);
  let cursor = 0;
  const slices = items.map((it) => {
    const fraction = total > 0 ? safe(it.value) / total : 0;
    const startAngle = cursor * 360;
    cursor += fraction;
    // Clamp the final cumulative value so float drift can't leave a hairline gap / overshoot.
    const endAngle = Math.min(cursor, 1) * 360;
    return { ...it, fraction, startAngle, endAngle };
  });
  return { total, slices };
}

function polar(cx: number, cy: number, r: number, angleDeg: number): [number, number] {
  const rad = (angleDeg * Math.PI) / 180;
  return [cx + r * Math.sin(rad), cy - r * Math.cos(rad)];
}

const f = (n: number) => Number(n.toFixed(3));

/**
 * SVG path for one donut segment. Use with fillRule="evenodd".
 * A sweep of ~360° (a single 100% slice) can't be drawn as one arc — start and
 * end points coincide, so the browser draws nothing — so it is emitted as a
 * full ring made of two half-arcs per circle.
 */
export function donutSegmentPath(
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  startAngle: number,
  endAngle: number
): string {
  const sweep = endAngle - startAngle;
  if (!(sweep > 0)) return "";

  if (sweep >= 359.999) {
    const [ox1, oy1] = polar(cx, cy, outerR, 0);
    const [ox2, oy2] = polar(cx, cy, outerR, 180);
    const [ix1, iy1] = polar(cx, cy, innerR, 0);
    const [ix2, iy2] = polar(cx, cy, innerR, 180);
    return (
      `M${f(ox1)} ${f(oy1)}A${outerR} ${outerR} 0 1 1 ${f(ox2)} ${f(oy2)}A${outerR} ${outerR} 0 1 1 ${f(ox1)} ${f(oy1)}Z` +
      `M${f(ix1)} ${f(iy1)}A${innerR} ${innerR} 0 1 0 ${f(ix2)} ${f(iy2)}A${innerR} ${innerR} 0 1 0 ${f(ix1)} ${f(iy1)}Z`
    );
  }

  const large = sweep > 180 ? 1 : 0;
  const [osx, osy] = polar(cx, cy, outerR, startAngle);
  const [oex, oey] = polar(cx, cy, outerR, endAngle);
  const [iex, iey] = polar(cx, cy, innerR, endAngle);
  const [isx, isy] = polar(cx, cy, innerR, startAngle);
  return (
    `M${f(osx)} ${f(osy)}A${outerR} ${outerR} 0 ${large} 1 ${f(oex)} ${f(oey)}` +
    `L${f(iex)} ${f(iey)}A${innerR} ${innerR} 0 ${large} 0 ${f(isx)} ${f(isy)}Z`
  );
}

/** Home page: status split. "Not required" is excluded upstream (SiteStats.total already omits it). */
export function statusItems(counts: { completed: number; inProgress: number; notStarted: number }): PieItem[] {
  return [
    { key: "completed", label: "Completed", value: counts.completed, color: "var(--pie-completed)" },
    { key: "in-progress", label: "In progress", value: counts.inProgress, color: "var(--pie-in-progress)" },
    { key: "not-started", label: "Not started", value: counts.notStarted, color: "var(--pie-not-started)" },
  ];
}

export type StageLike = { stageNo: number; stageName: string; completed: number; applicable: number };

/**
 * Site page: one slice per stage = that stage's completed steps, so the
 * coloured slices together equal the site's overall % (completed / total
 * applicable). The grey "Remaining" slice is everything not yet completed.
 */
export function stageContributionItems(stages: StageLike[]): PieItem[] {
  const completed = stages.reduce((sum, s) => sum + safe(s.completed), 0);
  const applicable = stages.reduce((sum, s) => sum + safe(s.applicable), 0);

  const items: PieItem[] = stages.map((s, i) => {
    const own = s.applicable > 0 ? Math.round((s.completed / s.applicable) * 100) : 0;
    return {
      key: `stage-${s.stageNo}`,
      label: `Stage ${s.stageNo}`,
      value: s.completed,
      color: `var(--pie-${(i % PIE_PALETTE_SIZE) + 1})`,
      description: `${s.stageName} · ${s.completed} of ${s.applicable} steps done (${own}% of this stage)`,
    };
  });

  items.push({
    key: "remaining",
    label: "Remaining",
    value: Math.max(0, applicable - completed),
    color: "var(--pie-remaining)",
    description: "Steps not completed yet across all stages",
  });
  return items;
}
