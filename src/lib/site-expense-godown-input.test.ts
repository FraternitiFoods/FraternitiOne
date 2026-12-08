import { describe, expect, it } from "vitest";
import { parseStockInForm, parseStockItemForm, parseStockOutForm } from "./site-expense-godown-input";
import { parseContractForm } from "./site-expense-contract-input";

const TODAY = "2026-12-07";

describe("parseStockItemForm", () => {
  it("accepts an item; a blank minimum is 0", () => {
    const r = parseStockItemForm({ name: " Dome Camera ", unit: "Nos", minStock: "", isActive: "on" });
    expect(r.success && r.data).toEqual({ name: "Dome Camera", unit: "Nos", minStock: 0, isActive: true });
  });

  it("needs a name and a unit; the minimum must be a number", () => {
    expect(parseStockItemForm({ name: "", unit: "Nos" }).success).toBe(false);
    expect(parseStockItemForm({ name: "x", unit: "" }).success).toBe(false);
    expect(parseStockItemForm({ name: "x", unit: "Nos", minStock: "abc" }).success).toBe(false);
    expect(parseStockItemForm({ name: "x", unit: "Nos", minStock: "-1" }).success).toBe(false);
  });
});

describe("parseStockInForm", () => {
  const ok = { date: "", itemId: "i1", qty: "10", rate: "1,250.50", vendor: " Gogia ", billNo: "", remark: "" };

  it("accepts a Stock In; the date defaults to today", () => {
    const r = parseStockInForm(ok, TODAY);
    expect(r.success && r.data).toEqual({ date: TODAY, itemId: "i1", qty: 10, rate: 1250.5, vendor: "Gogia", billNo: null, remark: null });
  });

  it("quantity and rate must be positive numbers, the date not in the future", () => {
    for (const bad of [{ qty: "0" }, { qty: "-2" }, { qty: "abc" }, { qty: "1.234" }, { rate: "0" }, { rate: "" }, { date: "2026-12-08" }, { itemId: "" }]) {
      expect(parseStockInForm({ ...ok, ...bad }, TODAY).success, JSON.stringify(bad)).toBe(false);
    }
  });
});

describe("parseStockOutForm", () => {
  const ok = { date: "2026-12-01", itemId: "i1", qty: "5", siteId: "s1", challanOrReceiver: "CH-12", remark: "" };

  it("accepts a Stock Out", () => {
    const r = parseStockOutForm(ok, TODAY);
    expect(r.success && r.data).toEqual({ date: "2026-12-01", itemId: "i1", qty: 5, siteId: "s1", challanOrReceiver: "CH-12", remark: null });
  });

  it("needs an item, a site and a positive quantity", () => {
    for (const bad of [{ itemId: "" }, { siteId: "" }, { qty: "0" }, { qty: "" }]) {
      expect(parseStockOutForm({ ...ok, ...bad }, TODAY).success, JSON.stringify(bad)).toBe(false);
    }
  });
});

describe("parseContractForm", () => {
  const ok = { date: "", siteId: "s1", contractorName: " Sharma Civil ", scope: " Civil work ", agreedPrice: "5,00,000" };

  it("accepts a contract with no letter", () => {
    const r = parseContractForm(ok, TODAY);
    expect(r.success && r.data).toEqual({ date: TODAY, siteId: "s1", contractorName: "Sharma Civil", scope: "Civil work", agreedPrice: 500000, letter: null, removeLetter: false });
  });

  it("accepts a contract with a signed letter, all four parts together", () => {
    const r = parseContractForm({ ...ok, letterKey: "site-expense/letters/u1/a.pdf", letterName: "signed.pdf", letterMime: "application/pdf", letterSize: "1234" }, TODAY);
    expect(r.success && r.data.letter).toEqual({ storageKey: "site-expense/letters/u1/a.pdf", fileName: "signed.pdf", mimeType: "application/pdf", size: 1234 });
  });

  it("rejects a half-uploaded letter, a bad price and a missing contractor or scope", () => {
    expect(parseContractForm({ ...ok, letterKey: "k" }, TODAY).success).toBe(false);
    for (const bad of [{ agreedPrice: "0" }, { agreedPrice: "abc" }, { agreedPrice: "" }, { agreedPrice: "9999999999" }, { contractorName: " " }, { scope: "" }, { date: "2026-12-08" }]) {
      expect(parseContractForm({ ...ok, ...bad }, TODAY).success, JSON.stringify(bad)).toBe(false);
    }
  });

  it("reads the remove-letter box", () => {
    const r = parseContractForm({ ...ok, removeLetter: "on" }, TODAY);
    expect(r.success && r.data.removeLetter).toBe(true);
  });
});
