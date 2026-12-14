import { describe, expect, it } from "vitest";
import {
  advanceBalance,
  autoLinkContract,
  contractStatus,
  formatContractCode,
  isMultipleSite,
  masterContractFigures,
  nextContractLabel,
  siteContractFigures,
  validateAdvanceAdjust,
  type ContractLite,
} from "./contract-calc";
import { makeEntry, tick } from "./test-fixtures";

const c = (over: Partial<ContractLite> = {}): ContractLite => ({
  id: "k1",
  code: "C-001",
  siteId: "s1",
  contractor: "Raju Carpenter",
  label: "Raju Carpenter",
  price: 100000,
  deleted: false,
  ...over,
});

describe("contract labels and links", () => {
  it("same contractor twice on a site gets (2), (3)", () => {
    expect(nextContractLabel("Raju", [])).toBe("Raju");
    expect(nextContractLabel("Raju", ["Raju"])).toBe("Raju (2)");
    expect(nextContractLabel(" raju ", ["Raju", "raju (2)"])).toBe("raju (3)");
    expect(formatContractCode(7)).toBe("C-007");
  });
  it("auto-links only when exactly one contract of that site matches", () => {
    const list = [c({ id: "a", contractor: "Raju Carpenter" }), c({ id: "b", contractor: "Shyam Painter" }), c({ id: "z", siteId: "s2", contractor: "Raju Carpenter" })];
    expect(autoLinkContract("raju-carpenter", list, "s1")?.id).toBe("a");
    expect(autoLinkContract("Raju", list, "s1")?.id).toBe("a"); // partial, both 4+
    expect(autoLinkContract("Raj", list, "s1")).toBeNull(); // partial needs 4+
    expect(autoLinkContract("Unknown", list, "s1")).toBeNull();
    expect(autoLinkContract("Raju", [...list, c({ id: "d", contractor: "Raju Painter" })], "s1")).toBeNull(); // two hits
  });
  it("recognises Multiple", () => {
    for (const x of ["Multiple", "multiple sites", "ALL", "All sites", "sabhi site", "Sab Site"]) expect(isMultipleSite(x), x).toBe(true);
    expect(isMultipleSite("Madurai")).toBe(false);
  });
});

describe("contract paid: Vendor / Contractor entries count only Token Paid", () => {
  const k = c();
  const entries = [
    makeEntry({ id: "n1", contractId: "k1", amountPaid: 10000 }), // normal: full
    makeEntry({ id: "v1", contractId: "k1", amountPaid: 30000, tokenSection: "VENDOR_CONTRACTOR", payType: "A", tokenDate: "2026-12-07", tokenPaid: 12000, ticks: [tick()] }),
    makeEntry({ id: "v2", contractId: "k1", amountPaid: 5000, tokenSection: "VENDOR_CONTRACTOR", payType: "A", tokenDate: "2026-12-07", tokenPaid: 0 }), // not approved
    makeEntry({ id: "o", contractId: "other", amountPaid: 999 }),
  ];
  it("paid = normal in full + V/C token paid; payable = approved V/C amount - token paid", () => {
    const f = siteContractFigures(k, entries);
    expect(f.paid).toBe(22000);
    expect(f.payable).toBe(18000);
    expect(f.balance).toBe(78000);
    expect(f.percent).toBeCloseTo(0.22);
    expect(f.status).toBe("IN_PROGRESS");
  });
  it("a deleted entry drops out of paid and payable", () => {
    const after = entries.map((e) => (e.id === "v1" ? { ...e, deleted: true } : e));
    const f = siteContractFigures(k, after);
    expect(f.paid).toBe(10000);
    expect(f.payable).toBe(0);
  });
  it("status thresholds: not started, in progress, fully paid (within 0.5), over-paid (> price + 0.5)", () => {
    expect(contractStatus(1000, 0)).toBe("NOT_STARTED");
    expect(contractStatus(1000, 500)).toBe("IN_PROGRESS");
    expect(contractStatus(1000, 999.7)).toBe("FULLY_PAID");
    expect(contractStatus(1000, 1000.4)).toBe("FULLY_PAID");
    expect(contractStatus(1000, 1000.6)).toBe("OVER_PAID");
  });
});

describe("contractor advance (Multiple)", () => {
  const master = c({ id: "m", siteId: null, code: "C-010", price: 500000 });
  const share = c({ id: "sh", siteId: "s1", code: "C-011", price: 200000 });
  const advance = makeEntry({ id: "adv", siteId: null, isAdvance: true, contractId: "m", amountPaid: 100000, tokenSection: "VENDOR_CONTRACTOR", payType: "A", tokenDate: "2026-12-07", tokenPaid: 60000 });
  // the adjust entry: payer Office, paid = received = 25000, linked to the share contract
  const adjust = makeEntry({ id: "adj", contractId: "sh", amountPaid: 25000, amountReceived: 25000, source: "ADVANCE_ADJUST" });
  const moves = [{ masterContractId: "m", entryId: "adj", amount: 25000 }];

  it("advance balance = Token Paid on advance entries - adjustments", () => {
    expect(advanceBalance(master, [advance], [])).toBe(60000);
    expect(advanceBalance(master, [advance, adjust], moves)).toBe(35000);
  });
  it("deleting the adjust entry returns the money to the advance balance", () => {
    const deleted = { ...adjust, deleted: true };
    expect(advanceBalance(master, [advance, deleted], moves)).toBe(60000);
  });
  it("master paid counts the adjusted amount once (no double counting)", () => {
    const f = masterContractFigures(master, [master, share], [advance, adjust], moves);
    // advance given 60000 + share paid 25000 - adjusted 25000
    expect(f.paid).toBe(60000);
    expect(f.advanceBalance).toBe(35000);
  });
  it("validates an adjustment", () => {
    const shares = [share];
    expect(validateAdvanceAdjust({ amount: 10000, balance: 35000, shareContractId: "sh", shareContracts: shares })).toBeNull();
    expect(validateAdvanceAdjust({ amount: 36000, balance: 35000, shareContractId: "sh", shareContracts: shares })).toMatch(/balance/i);
    expect(validateAdvanceAdjust({ amount: 0, balance: 35000, shareContractId: "sh", shareContracts: shares })).not.toBeNull();
    expect(validateAdvanceAdjust({ amount: 1, balance: 35000, shareContractId: "nope", shareContracts: shares })).toMatch(/contract/i);
  });
});
