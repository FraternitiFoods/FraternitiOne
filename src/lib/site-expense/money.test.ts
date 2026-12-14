import { describe, expect, it } from "vitest";
import { formatInr, parseAmount, round2, splitByWeights } from "./money";
import { splitVendorAmounts } from "./vendor-split";

describe("money", () => {
  it("parses typed amounts like the sheet did", () => {
    expect(parseAmount("Rs. 1,250/-")).toBe(1250);
    expect(parseAmount("₹ 99.5")).toBe(99.5);
    expect(parseAmount("abc")).toBeNull();
    expect(parseAmount("")).toBeNull();
    expect(parseAmount("-5")).toBeNull();
    expect(parseAmount(0)).toBe(0);
  });

  it("rounds through paise", () => {
    expect(round2(0.1 + 0.2)).toBe(0.3);
  });

  it("splits so that shares add up exactly (last share takes the rounding)", () => {
    const shares = splitByWeights(100, [1, 1, 1]);
    expect(shares).toEqual([33.33, 33.33, 33.34]);
    expect(shares.reduce((a, b) => a + Math.round(b * 100), 0)).toBe(10000);
  });

  it("vendor split with stock: 102000 over 6, 9, 12 and stock 7 totals exactly 102000", () => {
    const r = splitVendorAmounts({
      sites: ["Madurai", "Ayodhya", "Hisar"],
      qtyText: "Madurai-6, Ayodhya-9, Hisar-12, STOCK IH-7",
      amounts: { total: 102000, received: 0, ask: 102000 },
    });
    expect(r.byQty).toBe(true);
    expect(r.parts.map((p) => p.amounts.ask)).toEqual([18000, 27000, 36000]);
    expect(r.stock?.amounts.ask).toBe(21000);
    const sum = r.parts.reduce((s, p) => s + Math.round(p.amounts.ask * 100), 0) + Math.round((r.stock?.amounts.ask ?? 0) * 100);
    expect(sum).toBe(102000 * 100);
  });

  it("formats in Indian grouping", () => {
    expect(formatInr(1234567.5)).toBe("₹12,34,567.50");
    expect(formatInr(5410, 0)).toBe("₹5,410");
  });
});
