import { describe, expect, it } from "vitest";
import {
  bucketDaily,
  buildCategoryReport,
  buildSiteCategoryGrid,
  compactMoney,
  istDayKey,
  istDayStartUtc,
  lastNDays,
  monthStartOf,
  percentOf,
  shareRows,
  silentSites,
  sumLast,
  topSitesByLeft,
  type ReportCategory,
} from "./site-expense-report-calc";

describe("India days", () => {
  it("an instant belongs to the Indian calendar day", () => {
    // 19:00 UTC on 6 Dec = 00:30 IST on 7 Dec.
    expect(istDayKey(new Date("2026-12-06T19:00:00Z"))).toBe("2026-12-07");
    expect(istDayKey(new Date("2026-12-06T18:00:00Z"))).toBe("2026-12-06");
  });

  it("a day starts at 00:00 IST", () => {
    expect(istDayStartUtc("2026-12-07").toISOString()).toBe("2026-12-06T18:30:00.000Z");
  });

  it("lastNDays runs oldest to today, across month and year ends", () => {
    expect(lastNDays("2026-12-07", 3)).toEqual(["2026-12-05", "2026-12-06", "2026-12-07"]);
    expect(lastNDays("2027-01-02", 4)).toEqual(["2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02"]);
    expect(lastNDays("2026-12-07", 14)).toHaveLength(14);
  });

  it("month start", () => {
    expect(monthStartOf("2026-12-07")).toBe("2026-12-01");
  });
});

describe("daily buckets", () => {
  const days = lastNDays("2026-12-07", 3);
  const at = (iso: string) => new Date(iso);

  it("sums paid and counts per Indian day, with zeros for quiet days", () => {
    const points = bucketDaily(
      [
        { at: at("2026-12-07T05:00:00Z"), amount: 100.1 },
        { at: at("2026-12-07T06:00:00Z"), amount: 0.2 },
        { at: at("2026-12-05T10:00:00Z"), amount: 50 },
        { at: at("2026-12-01T10:00:00Z"), amount: 999 }, // outside the window
      ],
      days
    );
    expect(points).toEqual([
      { date: "2026-12-05", paid: 50, count: 1 },
      { date: "2026-12-06", paid: 0, count: 0 },
      { date: "2026-12-07", paid: 100.3, count: 2 },
    ]);
  });

  it("sumLast covers today and the previous days", () => {
    const points = bucketDaily(
      [
        { at: at("2026-12-07T05:00:00Z"), amount: 10 },
        { at: at("2026-12-06T05:00:00Z"), amount: 20 },
        { at: at("2026-12-05T05:00:00Z"), amount: 30 },
      ],
      days
    );
    expect(sumLast(points, 1)).toEqual({ paid: 10, count: 1 });
    expect(sumLast(points, 2)).toEqual({ paid: 30, count: 2 });
    expect(sumLast(points, 3)).toEqual({ paid: 60, count: 3 });
  });
});

describe("shares", () => {
  it("percent with one decimal, 0 for no total", () => {
    expect(percentOf(1, 3)).toBe(33.3);
    expect(percentOf(5, 0)).toBe(0);
  });

  it("share rows are biggest first and add up", () => {
    const rows = shareRows([
      { key: "OFFICE", paid: 600, count: 2 },
      { key: "SITE_SUPERVISOR", paid: 300, count: 5 },
      { key: "KM", paid: 100, count: 1 },
    ]);
    expect(rows.map((r) => r.key)).toEqual(["OFFICE", "SITE_SUPERVISOR", "KM"]);
    expect(rows.map((r) => r.pct)).toEqual([60, 30, 10]);
    expect(shareRows([])).toEqual([]);
  });
});

describe("sites", () => {
  const s = (id: string, paid: number, received: number, last: string | null) => ({
    id,
    name: `Site ${id}`,
    paid,
    received,
    count: 1,
    lastEntryAt: last ? new Date(last) : null,
  });

  it("top sites by money left: owed only, biggest first, capped", () => {
    const top = topSitesByLeft([s("a", 1000, 1000, null), s("b", 500, 100, null), s("c", 900, 100, null), s("d", 50, 0, null)], 2);
    expect(top.map((x) => [x.id, x.left])).toEqual([["c", 800], ["b", 400]]);
    expect(topSitesByLeft([s("a", 10, 10, null)], 10)).toEqual([]);
  });

  it("silent sites: 7+ days since the last entry, never-used sites excluded", () => {
    const now = new Date("2026-12-07T12:00:00Z");
    const out = silentSites(
      [s("a", 1, 0, "2026-11-20T12:00:00Z"), s("b", 1, 0, "2026-12-01T12:00:00Z"), s("c", 1, 0, "2026-12-06T12:00:00Z"), s("d", 0, 0, null)],
      now
    );
    expect(out).toEqual([{ id: "a", name: "Site a", days: 17 }]); // b is 6 days, c is 1 day, d never had an entry
    // exactly 7 days counts as silent
    expect(silentSites([s("e", 1, 0, "2026-11-30T12:00:00Z")], now).map((x) => x.id)).toEqual(["e"]);
    expect(silentSites([s("f", 1, 0, "2026-12-01T12:00:00Z")], now)).toEqual([]);
  });
});

const cats: ReportCategory[] = [
  { id: "c1", mainGroup: "1. Construction", name: "Plumbing", isActive: true },
  { id: "c2", mainGroup: "1. Construction", name: "Paint", isActive: true },
  { id: "c3", mainGroup: "2. Interior", name: "Lights", isActive: true },
  { id: "c4", mainGroup: "2. Interior", name: "Old", isActive: false },
];

describe("buildCategoryReport (Overview table)", () => {
  it("rolls up rows, groups and totals, with % of total and the selected site beside it", () => {
    const r = buildCategoryReport({
      categories: cats,
      all: [
        { categoryId: "c1", paid: 600, received: 600, count: 2 },
        { categoryId: "c2", paid: 200, received: 0, count: 1 },
        { categoryId: "c3", paid: 200, received: 50, count: 1 },
      ],
      site: [{ categoryId: "c1", paid: 100, received: 100, count: 1 }, { categoryId: "c3", paid: 300, received: 0, count: 1 }],
    });
    expect(r.groups.map((g) => g.mainGroup)).toEqual(["1. Construction", "2. Interior"]);
    const [g1, g2] = r.groups;
    expect(g1.rows[0]).toMatchObject({ name: "Plumbing", paid: 600, received: 600, left: 0, count: 2, pct: 60, sitePaid: 100, sitePct: 25 });
    expect(g1.rows[1]).toMatchObject({ name: "Paint", paid: 200, left: 200, pct: 20 });
    expect(g1).toMatchObject({ paid: 800, received: 600, left: 200, count: 3, pct: 80, sitePaid: 100 });
    expect(g2.rows.map((x) => x.name)).toEqual(["Lights"]); // "Old" has no entries: hidden
    expect(g2.rows[0]).toMatchObject({ sitePaid: 300, sitePct: 75 });
    expect(r.totals).toEqual({ paid: 1000, received: 650, left: 350, count: 4, sitePaid: 400, siteCount: 2 });
  });

  it("keeps an inactive category that still holds money, and routes unknown categories to Uncategorized", () => {
    const r = buildCategoryReport({
      categories: cats,
      all: [
        { categoryId: "c4", paid: 50, received: 50, count: 1 },
        { categoryId: null, paid: 70, received: 0, count: 1 },
        { categoryId: "gone", paid: 30, received: 0, count: 1 },
      ],
      site: [],
    });
    const interior = r.groups.find((g) => g.mainGroup === "2. Interior")!;
    expect(interior.rows.map((x) => x.name)).toContain("Old");
    const other = r.groups.find((g) => g.mainGroup === "11. Other / Uncategorized")!;
    expect(other.rows[0]).toMatchObject({ categoryId: null, name: "Uncategorized", paid: 100, count: 2 });
    expect(r.totals.paid).toBe(150);
    expect(r.totals.sitePaid).toBe(0);
  });

  it("merges several source rows of one category (no paise drift)", () => {
    const r = buildCategoryReport({
      categories: cats,
      all: [
        { categoryId: "c1", paid: 0.1, received: 0, count: 1 },
        { categoryId: "c1", paid: 0.2, received: 0, count: 1 },
      ],
      site: [],
    });
    expect(r.totals.paid).toBe(0.3);
  });

  it("an empty set gives no groups and zero totals; categories with no entries are not listed", () => {
    const r = buildCategoryReport({ categories: cats, all: [], site: [] });
    expect(r.groups).toEqual([]);
    expect(r.totals).toEqual({ paid: 0, received: 0, left: 0, count: 0, sitePaid: 0, siteCount: 0 });
    const some = buildCategoryReport({ categories: cats, all: [{ categoryId: "c1", paid: 10, received: 0, count: 1 }], site: [] });
    expect(some.groups.flatMap((g) => g.rows.map((x) => x.name))).toEqual(["Plumbing"]);
  });
});

describe("buildSiteCategoryGrid (Reports)", () => {
  const sites = [
    { id: "sB", name: "Beta" },
    { id: "sA", name: "Alpha" },
    { id: "sZ", name: "Empty" },
  ];

  it("categories down, sites across; rows, columns and grand total agree", () => {
    const g = buildSiteCategoryGrid({
      categories: cats,
      sites,
      cells: [
        { siteId: "sA", categoryId: "c1", amount: 100 },
        { siteId: "sB", categoryId: "c1", amount: 50 },
        { siteId: "sA", categoryId: "c3", amount: 25 },
        { siteId: "sA", categoryId: "c1", amount: 10 }, // same cell again: adds up
      ],
    });
    expect(g.columns.map((c) => [c.name, c.total])).toEqual([["Alpha", 135], ["Beta", 50]]); // "Empty" site left out
    expect(g.groups.map((x) => x.mainGroup)).toEqual(["1. Construction", "2. Interior"]);
    expect(g.groups[0].rows).toEqual([{ categoryId: "c1", name: "Plumbing", byColumn: [110, 50], total: 160 }]); // Paint has nothing: hidden
    expect(g.groups[0]).toMatchObject({ byColumn: [110, 50], total: 160 });
    expect(g.groups[1]).toMatchObject({ byColumn: [25, 0], total: 25 });
    expect(g.totals).toEqual({ byColumn: [135, 50], total: 185 });
    // the grand total from the rows equals the grand total from the columns
    expect(g.totals.total).toBe(g.columns.reduce((n, c) => n + c.total, 0));
  });

  it("unknown or missing categories become an Uncategorized row", () => {
    const g = buildSiteCategoryGrid({
      categories: cats,
      sites,
      cells: [
        { siteId: "sA", categoryId: null, amount: 40 },
        { siteId: "sA", categoryId: "gone", amount: 60 },
      ],
    });
    expect(g.groups[0]).toMatchObject({ mainGroup: "11. Other / Uncategorized", total: 100 });
    expect(g.groups[0].rows[0]).toMatchObject({ categoryId: null, name: "Uncategorized", total: 100 });
  });

  it("no data gives an empty grid", () => {
    const g = buildSiteCategoryGrid({ categories: cats, sites, cells: [] });
    expect(g).toEqual({ columns: [], groups: [], totals: { byColumn: [], total: 0 } });
  });
});

describe("compactMoney", () => {
  it("Indian short units", () => {
    expect(compactMoney(0)).toBe("0");
    expect(compactMoney(950)).toBe("950");
    expect(compactMoney(1250)).toBe("1.3k");
    expect(compactMoney(250_000)).toBe("2.5L");
    expect(compactMoney(75_566_242)).toBe("7.6Cr");
  });
});
