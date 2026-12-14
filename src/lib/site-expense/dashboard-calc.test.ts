import { describe, expect, it } from "vitest";
import { categoryTable, dailySeries, formActivity, silentSites, topByOutstanding } from "./dashboard-calc";

const TODAY = "2026-12-11";
// IST noon of a given day
const at = (day: string) => `${day}T06:30:00.000Z`;

describe("dashboard activity", () => {
  const entries = [
    { createdAt: at("2026-12-11"), amountPaid: 1000, taxInvoice: true },
    { createdAt: at("2026-12-11"), amountPaid: 500, taxInvoice: false },
    { createdAt: at("2026-12-05"), amountPaid: 200, taxInvoice: null }, // exactly 6 days back: inside 7
    { createdAt: at("2026-12-04"), amountPaid: 300, taxInvoice: false }, // 7 days back: outside
    { createdAt: at("2026-11-30"), amountPaid: 900, taxInvoice: true },
  ];
  it("today, last 7 days (incl. today), this month, entries without tax invoice", () => {
    expect(formActivity(entries, TODAY)).toEqual({
      todayCount: 2, todayAmount: 1500,
      last7Count: 3, last7Amount: 1700,
      monthCount: 4, monthAmount: 2000,
      noTaxInvoice: 2,
    });
  });
  it("a late-evening UTC entry already belongs to the next India day", () => {
    const a = formActivity([{ createdAt: "2026-12-10T19:30:00.000Z", amountPaid: 10, taxInvoice: null }], TODAY);
    expect(a.todayCount).toBe(1);
  });
  it("14-day series is zero-filled, oldest first, ending today", () => {
    const s = dailySeries(entries, TODAY, 14);
    expect(s).toHaveLength(14);
    expect(s[13]).toEqual({ day: TODAY, amount: 1500, count: 2 });
    expect(s[0].day).toBe("2026-11-28");
    expect(s.find((d) => d.day === "2026-12-08")).toEqual({ day: "2026-12-08", amount: 0, count: 0 });
  });
});

describe("sites", () => {
  it("silent = latest entry 7+ days ago; no entries yet is not silent", () => {
    const sites = [
      { id: "a", name: "A", lastEntryDate: "2026-12-04" },
      { id: "b", name: "B", lastEntryDate: "2026-12-05" },
      { id: "c", name: "C", lastEntryDate: null },
    ];
    expect(silentSites(sites, TODAY).map((s) => s.id)).toEqual(["a"]);
  });
  it("top by outstanding", () => {
    const top = topByOutstanding([
      { id: "a", name: "A", paid: 100, received: 100 },
      { id: "b", name: "B", paid: 500, received: 100 },
      { id: "c", name: "C", paid: 300, received: 0 },
    ], 2);
    expect(top.map((s) => [s.name, s.left])).toEqual([["B", 400], ["C", 300]]);
  });
});

describe("category table", () => {
  const cats = [
    { id: "p", name: "Paint Material", groupName: "1. Construction Work & Labour" },
    { id: "t", name: "Tiles", groupName: "1. Construction Work & Labour" },
    { id: "tv", name: "TV", groupName: "5. Electronics" },
  ];
  const t = categoryTable(
    [
      { categoryId: "p", categoryText: "Paint Material", paid: 600, received: 100, count: 2 },
      { categoryId: "t", categoryText: "Tiles", paid: 200, received: 200, count: 1 },
      { categoryId: "tv", categoryText: "TV", paid: 100, received: 0, count: 1 },
      { categoryId: null, categoryText: "Glass Work", paid: 100, received: 0, count: 1 },
    ],
    cats
  );
  it("groups, expands items, shares of the total, and an Others group", () => {
    expect(t.total).toBe(1000);
    expect(t.groups.map((g) => g.groupName)).toEqual(["1. Construction Work & Labour", "5. Electronics", "Others (not in list)"]);
    expect(t.groups[0]).toMatchObject({ paid: 800, received: 300, balance: 500, count: 3, share: 0.8 });
    expect(t.groups[0].items.map((i) => i.name)).toEqual(["Paint Material", "Tiles"]);
    expect(t.groups[2].items[0].name).toBe("Glass Work");
  });
});
