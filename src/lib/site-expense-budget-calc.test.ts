import { describe, expect, it } from "vitest";
import {
  budgetNote,
  buildBudget,
  contractSummary,
  costPerSqft,
  effectiveCategoryId,
  parseExpectedFields,
  varianceOf,
  type BudgetCategory,
} from "./site-expense-budget-calc";

const cats: BudgetCategory[] = [
  { id: "c1", mainGroup: "1. Construction Work & Labour", name: "Plumbing Material", isActive: true },
  { id: "c2", mainGroup: "1. Construction Work & Labour", name: "Plumbing Labour", isActive: true },
  { id: "c3", mainGroup: "2. Interior Work", name: "Lights", isActive: true },
  { id: "c4", mainGroup: "2. Interior Work", name: "Old item", isActive: false },
];

describe("effective category", () => {
  it("Accounts' final pick wins, then the form's, then the catch-all", () => {
    expect(effectiveCategoryId({ budgetCategoryId: "b", categoryId: "f" }, "o")).toBe("b");
    expect(effectiveCategoryId({ budgetCategoryId: null, categoryId: "f" }, "o")).toBe("f");
    expect(effectiveCategoryId({ budgetCategoryId: null, categoryId: null }, "o")).toBe("o");
    expect(effectiveCategoryId({ budgetCategoryId: null, categoryId: null }, null)).toBeNull();
  });
});

describe("buildBudget", () => {
  it("Expected vs Actual per row, group totals and grand total; variance = Expected - Actual", () => {
    const { groups, totals } = buildBudget({
      categories: cats,
      expected: new Map([["c1", 10000], ["c2", 5000], ["c3", 2000]]),
      actuals: [
        { categoryId: "c1", amount: 12000, count: 2 },
        { categoryId: "c2", amount: 1000, count: 1 },
      ],
    });
    expect(groups.map((g) => g.mainGroup)).toEqual(["1. Construction Work & Labour", "2. Interior Work"]);
    const g1 = groups[0];
    expect(g1.rows[0]).toMatchObject({ name: "Plumbing Material", expected: 10000, actual: 12000, variance: -2000, count: 2, note: "2 entries approved" });
    expect(g1.rows[1]).toMatchObject({ variance: 4000, note: "1 entry approved" });
    expect(g1).toMatchObject({ expected: 15000, actual: 13000, variance: 2000, count: 3 });
    expect(groups[1].rows[0]).toMatchObject({ name: "Lights", expected: 2000, actual: 0, variance: 2000, note: "" });
    expect(totals).toEqual({ expected: 17000, actual: 13000, variance: 4000, count: 3 });
  });

  it("with nothing approved, Actual is 0 everywhere (approving later changes it, unapproving reverses it)", () => {
    const none = buildBudget({ categories: cats, expected: new Map([["c1", 500]]), actuals: [] });
    expect(none.totals).toEqual({ expected: 500, actual: 0, variance: 500, count: 0 });
    const one = buildBudget({ categories: cats, expected: new Map([["c1", 500]]), actuals: [{ categoryId: "c1", amount: 120.5, count: 1 }] });
    expect(one.totals).toEqual({ expected: 500, actual: 120.5, variance: 379.5, count: 1 });
  });

  it("hides an inactive category unless it still holds money", () => {
    const hidden = buildBudget({ categories: cats, expected: new Map(), actuals: [] });
    expect(hidden.groups[1].rows.map((r) => r.name)).toEqual(["Lights"]);
    const shownByExpected = buildBudget({ categories: cats, expected: new Map([["c4", 100]]), actuals: [] });
    expect(shownByExpected.groups[1].rows.map((r) => r.name)).toContain("Old item");
    const shownByActual = buildBudget({ categories: cats, expected: new Map(), actuals: [{ categoryId: "c4", amount: 50, count: 1 }] });
    expect(shownByActual.groups[1].rows.map((r) => r.name)).toContain("Old item");
  });

  it("approved spend with no known category goes to an Uncategorized row so totals still match", () => {
    const { groups, totals } = buildBudget({
      categories: cats,
      expected: new Map(),
      actuals: [
        { categoryId: null, amount: 700, count: 1 },
        { categoryId: "gone", amount: 300, count: 1 },
      ],
    });
    const other = groups.find((g) => g.mainGroup === "11. Other / Uncategorized")!;
    expect(other.rows[0]).toMatchObject({ categoryId: null, name: "Uncategorized", actual: 1000, variance: -1000, count: 2 });
    expect(totals.actual).toBe(1000);
  });

  it("sums paise without drift", () => {
    const { totals } = buildBudget({
      categories: cats,
      expected: new Map(),
      actuals: [
        { categoryId: "c1", amount: 0.1, count: 1 },
        { categoryId: "c1", amount: 0.2, count: 1 },
      ],
    });
    expect(totals.actual).toBe(0.3);
  });
});

describe("summary numbers", () => {
  it("variance sign", () => {
    expect(varianceOf(100, 130)).toBe(-30);
    expect(varianceOf(100, 40)).toBe(60);
  });

  it("cost per sq ft needs an area", () => {
    expect(costPerSqft(250000, 1000)).toBe(250);
    expect(costPerSqft(1000, 3)).toBe(333.33);
    expect(costPerSqft(1000, null)).toBeNull();
    expect(costPerSqft(1000, 0)).toBeNull();
  });

  it("contract block: balance = committed - paid, uncommitted = Expected - committed", () => {
    expect(contractSummary({ committed: 500000, paid: 200000, expectedTotal: 800000 })).toEqual({
      committed: 500000,
      paid: 200000,
      balance: 300000,
      uncommitted: 300000,
    });
    expect(contractSummary({ committed: 0, paid: 0, expectedTotal: 0 })).toEqual({ committed: 0, paid: 0, balance: 0, uncommitted: 0 });
  });

  it("notes", () => {
    expect(budgetNote(0)).toBe("");
    expect(budgetNote(1)).toBe("1 entry approved");
    expect(budgetNote(3)).toBe("3 entries approved");
  });
});

describe("parseExpectedFields", () => {
  it("reads only expected:<id> fields; blank = 0", () => {
    const r = parseExpectedFields({ "expected:a": "1,00,000", "expected:b": "", "expected:c": "250.5", other: "x", siteId: "s" });
    expect(r.ok).toBe(true);
    if (r.ok) expect(Object.fromEntries(r.amounts)).toEqual({ a: 100000, b: 0, c: 250.5 });
  });

  it("names the category of a bad value", () => {
    const bad = parseExpectedFields({ "expected:a": "abc" });
    expect(bad).toMatchObject({ ok: false, categoryId: "a" });
    expect(parseExpectedFields({ "expected:a": "-5" }).ok).toBe(false);
    expect(parseExpectedFields({ "expected:a": "9999999999" }).ok).toBe(false);
  });
});
