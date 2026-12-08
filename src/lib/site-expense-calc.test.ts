import { describe, expect, it } from "vitest";
import {
  amountTone,
  approvalStatus,
  canSeeExpense,
  canTickSlot,
  countTicks,
  daysSince,
  isApproved,
  isValidIsoDate,
  leftToReimburse,
  parseAmount,
  receivedFor,
  receivedIsEditable,
  sumMoney,
  todayInIst,
  validateAmountPaid,
  validateExpenseDate,
  validateTokenDate,
} from "./site-expense-calc";

describe("received rule (handoff section 16)", () => {
  it("Office / KM Sir / Franchise payer: Received = Paid, so nothing is owed", () => {
    for (const payer of ["OFFICE", "KM_SIR_PAYMENT", "LOCALLY_BY_FRANCHISE"]) {
      const received = receivedFor({ payer, amountPaid: 2500 });
      expect(received).toBe(2500);
      expect(leftToReimburse(2500, received)).toBe(0);
    }
  });

  it("Site Supervisor payer: Received starts at 0, so the whole amount is owed", () => {
    const received = receivedFor({ payer: "SITE_SUPERVISOR", amountPaid: 2500 });
    expect(received).toBe(0);
    expect(leftToReimburse(2500, received)).toBe(2500);
  });

  it("Site Supervisor payer keeps the stored Received; setting it reduces what is owed", () => {
    expect(receivedFor({ payer: "SITE_SUPERVISOR", amountPaid: 2500, currentReceived: 1000 })).toBe(1000);
    expect(leftToReimburse(2500, 1000)).toBe(1500);
    expect(leftToReimburse(2500, 2500)).toBe(0);
  });

  it("only the Site Supervisor payer has an editable Received", () => {
    expect(receivedIsEditable("SITE_SUPERVISOR")).toBe(true);
    expect(receivedIsEditable("OFFICE")).toBe(false);
  });
});

describe("money", () => {
  it("sums in whole paise so floats do not drift", () => {
    expect(0.1 + 0.2).not.toBe(0.3);
    expect(sumMoney([0.1, 0.2])).toBe(0.3);
    expect(sumMoney([])).toBe(0);
    expect(leftToReimburse(100.1, 0.2)).toBe(99.9);
  });

  it("parses typed amounts", () => {
    expect(parseAmount("500")).toBe(500);
    expect(parseAmount("1,250.50")).toBe(1250.5);
    expect(parseAmount("₹ 7,55,66,242")).toBe(75566242);
    expect(parseAmount("12.345")).toBeNull();
    expect(parseAmount("abc")).toBeNull();
    expect(parseAmount("-5")).toBeNull();
    expect(parseAmount("")).toBeNull();
  });

  it("validates the paid amount", () => {
    expect(validateAmountPaid(100)).toBeNull();
    expect(validateAmountPaid(0)).toMatch(/more than zero/);
    expect(validateAmountPaid(null)).toMatch(/number/);
    expect(validateAmountPaid(100_000_001)).toMatch(/too large/);
    expect(validateAmountPaid(100_000_000)).toBeNull();
  });
});

describe("approvals", () => {
  const tick = (approved: boolean) => ({ approved });

  it("counts as approved as soon as ANY ONE approver has ticked (single rule)", () => {
    expect(isApproved([])).toBe(false);
    expect(isApproved([tick(false), tick(false), tick(false)])).toBe(false);
    expect(isApproved([tick(false), tick(true), tick(false)])).toBe(true);
    expect(isApproved([tick(true), tick(true), tick(true)])).toBe(true);
    expect(countTicks([tick(true), tick(false), tick(true)])).toBe(2);
  });

  it("unticking the only tick reverses approval", () => {
    expect(isApproved([tick(true)])).toBe(true);
    expect(isApproved([tick(false)])).toBe(false);
  });

  it("status and amount colour: none normal, 1-2 yellow, all 3 green", () => {
    expect(approvalStatus(0, 3)).toBe("PENDING");
    expect(approvalStatus(1, 3)).toBe("PARTLY");
    expect(approvalStatus(2, 3)).toBe("PARTLY");
    expect(approvalStatus(3, 3)).toBe("FULL");
    expect(amountTone(0, 3)).toBe("NORMAL");
    expect(amountTone(1, 3)).toBe("YELLOW");
    expect(amountTone(2, 3)).toBe("YELLOW");
    expect(amountTone(3, 3)).toBe("GREEN");
  });

  it("with no active slots nothing can be fully approved", () => {
    expect(approvalStatus(0, 0)).toBe("PENDING");
    expect(approvalStatus(1, 0)).toBe("PARTLY");
  });

  it("a user can tick only an active slot linked to them", () => {
    expect(canTickSlot({ slotUserId: "u1", slotActive: true, userId: "u1" })).toBe(true);
    expect(canTickSlot({ slotUserId: "u2", slotActive: true, userId: "u1" })).toBe(false);
    expect(canTickSlot({ slotUserId: null, slotActive: true, userId: "u1" })).toBe(false);
    expect(canTickSlot({ slotUserId: "u1", slotActive: false, userId: "u1" })).toBe(false);
  });
});

describe("dates", () => {
  it("todayInIst follows India's calendar, not the server's", () => {
    // 20:00 UTC on 6 Dec is already 7 Dec 01:30 in India.
    expect(todayInIst(new Date("2026-12-06T20:00:00Z"))).toBe("2026-12-07");
    expect(todayInIst(new Date("2026-12-06T10:00:00Z"))).toBe("2026-12-06");
  });

  it("rejects impossible dates", () => {
    expect(isValidIsoDate("2026-02-31")).toBe(false);
    expect(isValidIsoDate("2026-2-3")).toBe(false);
    expect(isValidIsoDate("2026-12-07")).toBe(true);
  });

  it("expense date: not in the future, not before 2020 (sheet typos like 2028 / 2055)", () => {
    const today = "2026-12-07";
    expect(validateExpenseDate("2026-12-07", today)).toBeNull();
    expect(validateExpenseDate("2026-12-08", today)).toMatch(/future/);
    expect(validateExpenseDate("2055-01-01", today)).toMatch(/future/);
    expect(validateExpenseDate("2019-12-31", today)).toMatch(/past/);
    expect(validateExpenseDate("nonsense", today)).toMatch(/valid/);
  });

  it("token date may be up to 60 days ahead", () => {
    const today = "2026-12-07";
    expect(validateTokenDate("2026-12-08", today)).toBeNull();
    expect(validateTokenDate("2027-02-05", today)).toBeNull();
    expect(validateTokenDate("2027-02-06", today)).toMatch(/ahead/);
  });
});

describe("visibility and silence", () => {
  it("scope ALL sees everything, OWN only own entries, NONE nothing", () => {
    expect(canSeeExpense("ALL", "u1", "u2")).toBe(true);
    expect(canSeeExpense("OWN", "u1", "u1")).toBe(true);
    expect(canSeeExpense("OWN", "u1", "u2")).toBe(false);
    expect(canSeeExpense("OWN", "u1", null)).toBe(false);
    expect(canSeeExpense("NONE", "u1", "u1")).toBe(false);
  });

  it("daysSince", () => {
    const now = new Date("2026-12-07T12:00:00Z");
    expect(daysSince(null, now)).toBeNull();
    expect(daysSince(new Date("2026-12-07T01:00:00Z"), now)).toBe(0);
    expect(daysSince(new Date("2026-11-30T12:00:00Z"), now)).toBe(7);
  });
});
