import { describe, expect, it } from "vitest";
import { parseSiteQty, splitVendorAmounts } from "./vendor-split";

describe("vendor split", () => {
  it("parses quantities and stock", () => {
    const q = parseSiteQty("Madurai-6, Ayodhya: 9; STOCK IH-7\nGodown 3");
    expect(q.items).toEqual([
      { key: "madurai", n: 6 },
      { key: "ayodhya", n: 9 },
    ]);
    expect(q.stock).toBe(10);
  });

  it("splits equally and ignores stock when a site has no qty", () => {
    const r = splitVendorAmounts({
      sites: ["Madurai", "Ayodhya", "Hisar"],
      qtyText: "Madurai-6, Ayodhya-9, STOCK-5",
      amounts: { total: 1000, received: 100, ask: 100 },
    });
    expect(r.byQty).toBe(false);
    expect(r.stock).toBeNull();
    expect(r.warning).toMatch(/barabar/);
    expect(r.parts.map((p) => p.amounts.ask)).toEqual([33.33, 33.33, 33.34]);
  });

  it("no qty text at all: equal split without a warning", () => {
    const r = splitVendorAmounts({ sites: ["A site", "B site"], qtyText: "", amounts: { total: 100, received: 0, ask: 50 } });
    expect(r.warning).toBeNull();
    expect(r.parts.map((p) => p.amounts.ask)).toEqual([25, 25]);
  });

  it("matches a qty name to a site loosely (4+ chars)", () => {
    const r = splitVendorAmounts({ sites: ["T-Ashok Vihar", "Hisar"], qtyText: "Ashok vihar-3, Hisar-1", amounts: { total: 400, received: 0, ask: 400 } });
    expect(r.byQty).toBe(true);
    expect(r.parts.map((p) => p.amounts.ask)).toEqual([300, 100]);
  });
});
