import { describe, expect, it } from "vitest";
import { contractProgress, nextContractCode } from "./site-expense-contract-calc";

describe("nextContractCode", () => {
  it("starts at C-001 and counts on", () => {
    expect(nextContractCode([])).toBe("C-001");
    expect(nextContractCode(["C-001"])).toBe("C-002");
    expect(nextContractCode(["C-001", "C-007", "C-003"])).toBe("C-008");
  });

  it("reads the number, so C-1000 comes after C-999 (not before, as text would sort)", () => {
    expect(nextContractCode(["C-999"])).toBe("C-1000");
    expect(nextContractCode(["C-999", "C-1000"])).toBe("C-1001");
  });

  it("ignores anything that is not a C-number", () => {
    expect(nextContractCode(["TMP-1", "c-5", "C-", "C-0x2"])).toBe("C-001");
  });
});

describe("contractProgress (handoff section 10)", () => {
  it("nothing paid: Not started, full balance, 0%", () => {
    expect(contractProgress(100000, 0)).toEqual({ paid: 0, balance: 100000, pct: 0, status: "NOT_STARTED", overpaid: false });
  });

  it("part paid: In progress with balance and %", () => {
    expect(contractProgress(100000, 25000)).toEqual({ paid: 25000, balance: 75000, pct: 25, status: "IN_PROGRESS", overpaid: false });
    expect(contractProgress(300, 100).pct).toBe(33.3);
  });

  it("paid in full: Fully paid, balance 0, 100%", () => {
    expect(contractProgress(100000, 100000)).toEqual({ paid: 100000, balance: 0, pct: 100, status: "FULLY_PAID", overpaid: false });
  });

  it("paid more than the price: still Fully paid, negative balance, flagged", () => {
    const p = contractProgress(100000, 110000);
    expect(p).toMatchObject({ status: "FULLY_PAID", balance: -10000, pct: 110, overpaid: true });
  });

  it("works in paise without float drift", () => {
    expect(contractProgress(0.3, 0.1 + 0.2)).toMatchObject({ paid: 0.3, balance: 0, status: "FULLY_PAID" });
    expect(contractProgress(1000.1, 500.05).balance).toBe(500.05);
  });
});
