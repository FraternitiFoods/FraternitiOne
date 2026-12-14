import { describe, expect, it } from "vitest";
import { buildSiteBudget, contractBlock, groupSortKey } from "./budget-calc";
import { leftToReimburse } from "./entry-rules";
import { makeEntry, tick } from "./test-fixtures";

const cats = [
  { id: "c-paint", groupName: "1. Construction Work & Labour", name: "Paint Material", sortOrder: 2 },
  { id: "c-tiles", groupName: "1. Construction Work & Labour", name: "Tiles", sortOrder: 1 },
  { id: "c-tv", groupName: "5. Electronics", name: "TV", sortOrder: 0 },
  { id: "c-unc", groupName: "11. Other / Uncategorized", name: "Uncategorized", sortOrder: 0 },
];

describe("site budget counts APPROVED entries only", () => {
  const entries = [
    makeEntry({ id: "1", amountPaid: 1000, categoryId: "c-paint", ticks: [tick()] }),
    makeEntry({ id: "2", amountPaid: 500, categoryId: "c-paint" }), // pending: not counted
    makeEntry({ id: "3", amountPaid: 2000, categoryId: "c-tiles", ticks: [tick("KARAN"), tick("ROHIT")] }),
    makeEntry({ id: "4", amountPaid: 300, categoryId: null, categoryText: "Glass Work", ticks: [tick()] }), // others
    makeEntry({ id: "5", amountPaid: 700, categoryId: "c-tv", ticks: [tick()], deleted: true }),
    makeEntry({ id: "6", amountPaid: 900, categoryId: "c-tv", ticks: [tick()], siteId: "s2" }),
    makeEntry({ id: "7", amountPaid: 800, categoryId: "c-tv", ticks: [tick()], siteId: null, isAdvance: true }),
  ];
  const b = buildSiteBudget({ siteId: "s1", entries, categories: cats, expected: { "c-paint": 1500, "c-tiles": 1000 }, areaSqft: 100 });

  it("only approved, live, this-site, non-advance entries are in till date", () => {
    expect(b.tillDate).toBe(3300);
    expect(b.groups[0].rows.map((r) => [r.name, r.tillDate])).toEqual([["Tiles", 2000], ["Paint Material", 1000]]);
  });
  it("an entry with an unknown category goes to 'Others (not in list)' so the total still adds up", () => {
    expect(b.others).toMatchObject({ tillDate: 300, count: 1, names: ["Glass Work"] });
    const grouped = b.groups.reduce((s, g) => s + g.tillDate, 0);
    expect(grouped + b.others.tillDate).toBe(b.tillDate);
  });
  it("variance = expected - till date (negative = over budget); group and grand totals", () => {
    const tiles = b.groups[0].rows[0];
    expect([tiles.expected, tiles.variance]).toEqual([1000, -1000]);
    expect(b.groups[0]).toMatchObject({ tillDate: 3000, expected: 2500, variance: -500 });
    expect(b.expected).toBe(2500);
    expect(b.variance).toBe(2500 - 3300);
  });
  it("cost per sq ft, or null when there is no area", () => {
    expect(b.costPerSqft).toBe(33);
    expect(buildSiteBudget({ siteId: "s1", entries, categories: cats, expected: {}, areaSqft: null }).costPerSqft).toBeNull();
  });
  it("unticking removes it from the budget at once", () => {
    const after = entries.map((e) => (e.id === "1" ? { ...e, ticks: [] } : e));
    expect(buildSiteBudget({ siteId: "s1", entries: after, categories: cats, expected: {}, areaSqft: null }).tillDate).toBe(2300);
  });
  it("changing the Budget Category moves the amount between categories", () => {
    const moved = entries.map((e) => (e.id === "1" ? { ...e, categoryId: "c-tiles" } : e));
    const m = buildSiteBudget({ siteId: "s1", entries: moved, categories: cats, expected: {}, areaSqft: null });
    expect(m.groups[0].rows.map((r) => [r.name, r.tillDate])).toEqual([["Tiles", 3000], ["Paint Material", 0]]);
  });
  it("orders groups by their number", () => {
    expect(b.groups.map((g) => groupSortKey(g.groupName))).toEqual([1, 5, 11]);
  });
});

describe("contract block of the budget", () => {
  it("committed, paid, balance, uncommitted = expected - committed", () => {
    expect(contractBlock({ expected: 100000, contracts: [{ price: 40000, paid: 10000 }, { price: 20000, paid: 20000 }] })).toEqual({
      committed: 60000, paid: 30000, balance: 30000, uncommitted: 40000,
    });
  });
});

describe("dashboard / ledger totals count ALL entries, approved or not", () => {
  it("left to reimburse is independent of approval", () => {
    expect(leftToReimburse(makeEntry({ amountPaid: 100, amountReceived: null, ticks: [] }))).toBe(100);
    expect(leftToReimburse(makeEntry({ amountPaid: 100, amountReceived: null, ticks: [tick()] }))).toBe(100);
  });
});
