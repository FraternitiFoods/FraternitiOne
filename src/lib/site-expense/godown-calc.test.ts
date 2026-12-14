import { describe, expect, it } from "vitest";
import { godownEntryDraft, godownEntryPatch, godownParticulars, stockFigures, stockOutValue, validateStockOut } from "./godown-calc";
import { budgetEntries } from "./budget-calc";
import { makeEntry, tick } from "./test-fixtures";

const fallback = { id: "c-unc", text: "Uncategorized" };

describe("godown (5.15)", () => {
  it("avg rate = IN amount / IN qty; in godown = IN - OUT; status", () => {
    const f = stockFigures([{ qty: 10, amount: 1000 }, { qty: 10, amount: 1400 }], [{ qty: 5 }], 3);
    expect(f).toMatchObject({ inQty: 20, inAmount: 2400, outQty: 5, onHand: 15, avgRate: 120, status: "OK" });
    expect(stockFigures([{ qty: 10, amount: 100 }], [{ qty: 8 }], 3).status).toBe("LOW");
    expect(stockFigures([{ qty: 10, amount: 100 }], [{ qty: 3 }], 7).status).toBe("LOW"); // <= min
    expect(stockFigures([{ qty: 1, amount: 100 }], [{ qty: 2 }], 0).status).toBe("MINUS");
  });
  it("refuses a stock out with no rate", () => {
    expect(validateStockOut(5, stockOutValue(5, 0))).toMatch(/rate/i);
    expect(validateStockOut(0, 100)).not.toBeNull();
    expect(validateStockOut(5, stockOutValue(5, 120))).toBeNull();
  });

  const input = { siteId: "s1", date: "2026-12-07", item: "Camera", qty: 12, unit: "Mtr", remark: "for lobby", value: 1440, takenBy: "Ravi", fallbackCategory: fallback };

  it("CREATE: entry with paid = received = value, Uncategorized, approval pending", () => {
    const d = godownEntryDraft(input);
    expect(d.particulars).toBe("Godown: Camera x 12 Mtr [Godown] - for lobby");
    expect(d).toMatchObject({ amountPaid: 1440, amountReceived: 1440, categoryText: "Uncategorized", source: "GODOWN", filledBy: "Godown - Ravi", siteId: "s1" });
    expect(d.payType).toBeNull();
  });
  it("godown rows CAN be approved on the website (unlike the sheet) and then count in the budget", () => {
    const e = makeEntry({ ...godownEntryDraft(input), id: "g", ticks: [], deleted: false, tokenPaid: 0, purchaseRef: null, createdAt: "2026-12-07T00:00:00Z" });
    expect(budgetEntries([e], "s1")).toHaveLength(0);
    expect(budgetEntries([{ ...e, ticks: [tick()] }], "s1")).toHaveLength(1);
  });
  it("EDIT: qty / item / site / date change updates the same entry's text and value only", () => {
    const p = godownEntryPatch({ ...input, qty: 20, siteId: "s2", value: stockOutValue(20, 120) });
    expect(p).toEqual({ siteId: "s2", date: "2026-12-07", particulars: godownParticulars("Camera", 20, "Mtr", "for lobby"), amountPaid: 2400, amountReceived: 2400 });
  });
  it("STOCK IN revalues: a new average rate changes the entry's value", () => {
    const before = stockFigures([{ qty: 10, amount: 1000 }], [], 0).avgRate;
    const after = stockFigures([{ qty: 10, amount: 1000 }, { qty: 10, amount: 2000 }], [], 0).avgRate;
    expect(stockOutValue(12, before)).toBe(1200);
    expect(stockOutValue(12, after)).toBe(1800);
  });
  it("DELETE: a deleted godown entry leaves the budget", () => {
    const e = makeEntry({ ...godownEntryDraft(input), id: "g", ticks: [tick()], deleted: true, tokenPaid: 0, purchaseRef: null, createdAt: "2026-12-07T00:00:00Z" });
    expect(budgetEntries([e], "s1")).toHaveLength(0);
  });
});
