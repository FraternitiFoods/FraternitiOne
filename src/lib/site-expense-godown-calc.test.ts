import { describe, expect, it } from "vitest";
import {
  availableToSend,
  checkStockInChange,
  checkStockOut,
  lineValue,
  stockLevel,
  valueOfSent,
  weightedAverageRate,
} from "./site-expense-godown-calc";

describe("value and average rate", () => {
  it("qty x rate to the paisa", () => {
    expect(lineValue(5, 1200)).toBe(6000);
    expect(lineValue(2.5, 10.1)).toBe(25.25);
    expect(lineValue(3, 33.33)).toBe(99.99);
    expect(lineValue(0.1, 0.2)).toBe(0.02);
  });

  it("the average rate is weighted by quantity (not a plain average of rates)", () => {
    // 10 @ 100 and 30 @ 200 -> (1000 + 6000) / 40 = 175, not 150.
    expect(weightedAverageRate([{ qty: 10, rate: 100 }, { qty: 30, rate: 200 }])).toBe(175);
    expect(weightedAverageRate([{ qty: 3, rate: 10 }, { qty: 3, rate: 11 }])).toBe(10.5);
    expect(weightedAverageRate([])).toBe(0);
    expect(weightedAverageRate([{ qty: 0, rate: 50 }])).toBe(0);
  });

  it("rounds the average to the paisa", () => {
    expect(weightedAverageRate([{ qty: 1, rate: 10 }, { qty: 2, rate: 10.01 }])).toBe(10.01);
    expect(weightedAverageRate([{ qty: 1, rate: 10 }, { qty: 1, rate: 10.01 }])).toBe(10.01); // 10.005 -> half-up
  });
});

describe("stockLevel", () => {
  const ins = [{ qty: 10, rate: 100 }, { qty: 30, rate: 200 }];

  it("in godown = in - out; value = in godown x average rate", () => {
    const l = stockLevel({ ins, totalOut: 5, minStock: 0 });
    expect(l).toEqual({ totalIn: 40, totalOut: 5, inGodown: 35, avgRate: 175, stockValue: 6125, status: "OK" });
  });

  it("Low stock when below the minimum; equal to the minimum is still OK; a minimum of 0 never alerts", () => {
    expect(stockLevel({ ins, totalOut: 35, minStock: 10 }).status).toBe("LOW"); // 5 < 10
    expect(stockLevel({ ins, totalOut: 30, minStock: 10 }).status).toBe("OK"); // 10 == 10
    expect(stockLevel({ ins, totalOut: 40, minStock: 0 }).status).toBe("OK");
    expect(stockLevel({ ins, totalOut: 40, minStock: 1 }).status).toBe("LOW");
  });

  it("an item with no stock in yet is empty and (with a minimum) low", () => {
    expect(stockLevel({ ins: [], totalOut: 0, minStock: 5 })).toMatchObject({ inGodown: 0, avgRate: 0, stockValue: 0, status: "LOW" });
  });
});

describe("blocking a Stock Out above available stock", () => {
  it("available = in - out, and an edit does not count its own old quantity", () => {
    expect(availableToSend({ totalIn: 40, totalOut: 5 })).toBe(35);
    expect(availableToSend({ totalIn: 40, totalOut: 5, excludeOutQty: 5 })).toBe(40);
  });

  it("allows up to exactly the available quantity, blocks anything more", () => {
    expect(checkStockOut(35, 35, "Nos")).toBeNull();
    expect(checkStockOut(35, 35.01, "Nos")).toMatch(/Only 35 Nos/);
    expect(checkStockOut(0, 1, "Mtr")).toMatch(/Only 0 Mtr/);
  });

  it("changing or deleting a Stock In can't drop the stock below what has gone out", () => {
    expect(checkStockInChange({ totalIn: 40, totalOut: 30, removeQty: 10, addQty: 0, unit: "Nos" })).toBeNull(); // 30 left in >= 30 out
    expect(checkStockInChange({ totalIn: 40, totalOut: 31, removeQty: 10, addQty: 0, unit: "Nos" })).toMatch(/31 Nos has already been sent/);
    expect(checkStockInChange({ totalIn: 40, totalOut: 35, removeQty: 10, addQty: 6, unit: "Nos" })).toBeNull(); // edit 10 -> 6: 36 >= 35
    expect(checkStockInChange({ totalIn: 40, totalOut: 35, removeQty: 10, addQty: 4, unit: "Nos" })).not.toBeNull(); // 34 < 35
  });
});

describe("site-wise value", () => {
  it("adds each Stock Out at the rate it was sent at", () => {
    expect(
      valueOfSent([
        { siteId: "a", itemId: "i1", qty: 5, rate: 1200 },
        { siteId: "a", itemId: "i2", qty: 2.5, rate: 10.1 },
      ])
    ).toBe(6025.25);
    expect(valueOfSent([])).toBe(0);
  });
});
