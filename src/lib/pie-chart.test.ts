import { describe, it, expect } from "vitest";
import { buildPie, donutSegmentPath, stageContributionItems, statusItems } from "./pie-chart";

const item = (key: string, value: number) => ({ key, label: key, value, color: "red" });

describe("buildPie", () => {
  it("splits proportionally, clockwise from 0deg, and ends at exactly 360", () => {
    const { total, slices } = buildPie([item("a", 1), item("b", 1), item("c", 2)]);
    expect(total).toBe(4);
    expect(slices.map((s) => s.fraction)).toEqual([0.25, 0.25, 0.5]);
    expect(slices[0].startAngle).toBe(0);
    expect(slices[0].endAngle).toBe(90);
    expect(slices[1].startAngle).toBe(90);
    expect(slices[2].endAngle).toBe(360);
  });

  it("is empty (all zero-width) when the total is 0", () => {
    const { total, slices } = buildPie([item("a", 0), item("b", 0)]);
    expect(total).toBe(0);
    expect(slices.every((s) => s.fraction === 0 && s.startAngle === 0 && s.endAngle === 0)).toBe(true);
  });

  it("keeps zero-value items (for the legend) with a zero-width arc", () => {
    const { slices } = buildPie([item("a", 0), item("b", 5)]);
    expect(slices).toHaveLength(2);
    expect(slices[0].startAngle).toBe(slices[0].endAngle);
    expect(slices[1].fraction).toBe(1);
  });

  it("treats negative / NaN / Infinity as 0", () => {
    const { total, slices } = buildPie([item("a", -3), item("b", NaN), item("c", Infinity), item("d", 2)]);
    expect(total).toBe(2);
    expect(slices[3].fraction).toBe(1);
  });

  it("never overshoots 360 through float drift", () => {
    const { slices } = buildPie(Array.from({ length: 13 }, (_, i) => item(`s${i}`, 0.1 + i * 0.07)));
    expect(slices[slices.length - 1].endAngle).toBeLessThanOrEqual(360);
    expect(slices[slices.length - 1].endAngle).toBeCloseTo(360, 6);
  });
});

describe("donutSegmentPath", () => {
  it("returns an empty path for a zero-width arc", () => {
    expect(donutSegmentPath(50, 50, 48, 30, 10, 10)).toBe("");
  });

  it("uses the large-arc flag only above 180deg", () => {
    expect(donutSegmentPath(50, 50, 48, 30, 0, 90)).toContain(" 0 0 1 ");
    expect(donutSegmentPath(50, 50, 48, 30, 0, 270)).toContain(" 0 1 1 ");
  });

  it("draws a 100% slice as a full ring (two circles) instead of a degenerate arc", () => {
    const d = donutSegmentPath(50, 50, 48, 30, 0, 360);
    expect(d.match(/M/g)).toHaveLength(2);
    expect(d.match(/A/g)).toHaveLength(4);
  });
});

describe("statusItems", () => {
  it("maps the three SiteStats counts, in Completed / In progress / Not started order", () => {
    const items = statusItems({ completed: 3, inProgress: 2, notStarted: 5 });
    expect(items.map((i) => [i.label, i.value])).toEqual([
      ["Completed", 3],
      ["In progress", 2],
      ["Not started", 5],
    ]);
  });
});

describe("stageContributionItems", () => {
  const stages = [
    { stageNo: 1, stageName: "Design", completed: 5, applicable: 10 },
    { stageNo: 2, stageName: "Build", completed: 0, applicable: 10 },
    { stageNo: 3, stageName: "Launch", completed: 5, applicable: 5 },
  ];

  it("gives each stage its completed count plus a Remaining slice for the rest", () => {
    const items = stageContributionItems(stages);
    expect(items.map((i) => [i.label, i.value])).toEqual([
      ["Stage 1", 5],
      ["Stage 2", 0],
      ["Stage 3", 5],
      ["Remaining", 15],
    ]);
  });

  it("coloured slices add up to exactly the overall completed / total", () => {
    const { slices } = buildPie(stageContributionItems(stages));
    const coloured = slices.filter((s) => s.key !== "remaining").reduce((sum, s) => sum + s.fraction, 0);
    expect(coloured).toBeCloseTo(10 / 25, 10);
  });

  it("a site with no applicable steps yields an empty chart, not NaN", () => {
    const { total, slices } = buildPie(
      stageContributionItems([{ stageNo: 1, stageName: "Only", completed: 0, applicable: 0 }])
    );
    expect(total).toBe(0);
    expect(slices.every((s) => Number.isFinite(s.fraction))).toBe(true);
  });

  it("cycles the palette instead of running off the end", () => {
    const many = Array.from({ length: 15 }, (_, i) => ({ stageNo: i + 1, stageName: "x", completed: 1, applicable: 2 }));
    const items = stageContributionItems(many);
    expect(items[13].color).toBe("var(--pie-1)");
  });
});
