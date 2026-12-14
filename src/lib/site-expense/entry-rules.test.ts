import { describe, expect, it } from "vitest";
import {
  applyPayerRule,
  approvalTone,
  canTickSlot,
  isApproved,
  isFieldLocked,
  leftToReimburse,
  pendingForSite,
  setTick,
} from "./entry-rules";
import { makeEntry, tick } from "./test-fixtures";

describe("payer / received rule (5.3)", () => {
  it("Site Supervisor: reimbursement pending, received empty, no suffix", () => {
    expect(applyPayerRule({ payer: "Site Supervisor", amountPaid: 500, particulars: "Paint" })).toEqual({
      amountReceived: null,
      particulars: "Paint",
    });
  });
  it("any other payer: received = paid and ' [Payer]' appended", () => {
    expect(applyPayerRule({ payer: "Office", amountPaid: 500, particulars: "Paint" })).toEqual({
      amountReceived: 500,
      particulars: "Paint [Office]",
    });
    expect(applyPayerRule({ payer: "KM Sir Payment", amountPaid: 80.5, particulars: "X" }).amountReceived).toBe(80.5);
  });
  it("no payer (manual entry): nothing changes", () => {
    expect(applyPayerRule({ payer: "", amountPaid: 500, particulars: "Paint" })).toEqual({ amountReceived: null, particulars: "Paint" });
    expect(applyPayerRule({ payer: null, amountPaid: 500, particulars: "Paint" }).amountReceived).toBeNull();
  });
  it("left to reimburse is paid - received, never negative", () => {
    expect(leftToReimburse({ amountPaid: 1000, amountReceived: 400 })).toBe(600);
    expect(leftToReimburse({ amountPaid: 1000, amountReceived: null })).toBe(1000);
    expect(leftToReimburse({ amountPaid: 100, amountReceived: 500 })).toBe(0);
  });
});

describe("approval (5.10)", () => {
  const at = new Date("2026-12-05T10:00:00Z");
  it("any ONE tick = approved; removing all = not approved", () => {
    let t = setTick([], "YASH", true, "Admin", at);
    expect(isApproved(t.ticks)).toBe(true);
    expect(t.log?.action).toBe("TICK");
    t = setTick(t.ticks, "KARAN", true, "Admin", at);
    expect(isApproved(t.ticks)).toBe(true);
    t = setTick(t.ticks, "YASH", false, "Admin", at);
    expect(isApproved(t.ticks)).toBe(true);
    t = setTick(t.ticks, "KARAN", false, "Admin", at);
    expect(isApproved(t.ticks)).toBe(false);
    expect(t.log).toMatchObject({ action: "UNTICK", slot: "KARAN", by: "Admin" });
  });
  it("ticking twice is a no-op with no log line", () => {
    const first = setTick([], "ROHIT", true, "Admin", at);
    const again = setTick(first.ticks, "ROHIT", true, "Admin", at);
    expect(again.log).toBeNull();
    expect(again.ticks).toHaveLength(1);
  });
  it("tone: 1-2 ticks yellow, 3 green", () => {
    expect([0, 1, 2, 3].map(approvalTone)).toEqual(["none", "partial", "partial", "full"]);
  });
  it("Admin ticks every slot; others only their own", () => {
    expect(canTickSlot({ role: "ADMIN" }, "ROHIT")).toBe(true);
    expect(canTickSlot({ role: "ACCOUNTS" }, "ROHIT")).toBe(false);
    expect(canTickSlot({ role: "ACCOUNTS" }, "ROHIT", "ROHIT")).toBe(true);
  });
  it("approve-all-pending picks live, unticked entries of that site only", () => {
    const list = [
      makeEntry({ id: "a" }),
      makeEntry({ id: "b", ticks: [tick()] }),
      makeEntry({ id: "c", deleted: true }),
      makeEntry({ id: "d", siteId: "s2" }),
      makeEntry({ id: "e", isAdvance: true, siteId: null }),
    ];
    expect(pendingForSite(list, "s1").map((e) => e.id)).toEqual(["a"]);
  });
  it("date, particulars and amount paid are locked; received / bill / tracking are not", () => {
    expect(["date", "particulars", "amountPaid"].every((f) => isFieldLocked(f as never))).toBe(true);
    expect(["amountReceived", "billReceived", "trackingId", "filedPrinted"].some((f) => isFieldLocked(f as never))).toBe(false);
  });
});
