import { describe, expect, it } from "vitest";
import type { MonthCode } from "./admin-rules";
import { applyLeave, leaveByDay, leaveDays, leavesClash, leaveText, parseLeaveInput, yearTotals, type LeaveDay } from "./leave";

const TODAY = "2026-12-30"; // a Wednesday; 2026-12-27 is a Sunday
const ok = { type: "CASUAL", from: "2026-12-31", to: "2027-01-02", half: "", reason: "family function" };
const parse = (over: object, byAdmin = false) => parseLeaveInput({ ...ok, ...over }, TODAY, byAdmin);

describe("parseLeaveInput", () => {
  it("accepts a normal request and a half day (one date only)", () => {
    expect(parse({})).toEqual({ ok: true, data: { type: "CASUAL", from: "2026-12-31", to: "2027-01-02", half: null, reason: "family function" } });
    expect(parse({ half: "FIRST" })).toMatchObject({ ok: true, data: { from: "2026-12-31", to: "2026-12-31", half: "FIRST" } });
  });
  it.each([
    ["an unknown type", { type: "PARTY" }],
    ["no date", { from: "" }],
    ["a date that does not exist", { from: "2026-02-30" }],
    ["an end before the start", { to: "2026-12-30" }],
    ["more than 31 days", { to: "2027-02-15" }],
    ["too far ahead", { from: "2027-12-01", to: "2027-12-01" }],
    ["no reason", { reason: "  " }],
  ])("refuses %s", (_name, over) => expect(parse(over).ok).toBe(false));
  it("an employee can go 7 days back, an Admin further", () => {
    expect(parse({ from: "2026-12-23", to: "2026-12-23" }).ok).toBe(true);
    expect(parse({ from: "2026-12-22", to: "2026-12-22" }).ok).toBe(false);
    expect(parse({ from: "2026-12-01", to: "2026-12-01" }, true).ok).toBe(true);
  });
  it("refuses anything that is not an object", () => {
    for (const raw of [null, undefined, "x", 5]) expect(parseLeaveInput(raw, TODAY).ok).toBe(false);
  });
});

describe("counting", () => {
  it("Sundays and holidays inside a leave are free; a half day is 0.5", () => {
    expect(leaveDays({ from: "2026-12-26", to: "2026-12-29", half: null }, new Set(["2026-12-28"]))).toBe(2);
    expect(leaveDays({ from: "2026-12-29", to: "2026-12-29", half: "FIRST" }, new Set())).toBe(0.5);
  });
  it("the year total only takes the part inside the year", () => {
    const l = { type: "SICK" as const, half: null, from: "2026-12-30", to: "2027-01-02" };
    expect(yearTotals([l], "2026", new Set()).SICK).toBe(2);
    expect(yearTotals([l], "2027", new Set()).SICK).toBe(2);
    expect(yearTotals([l], "2025", new Set()).SICK).toBe(0);
  });
});

describe("leavesClash", () => {
  const day = (half: "FIRST" | "SECOND" | null, from = "2026-12-29", to = from) => ({ from, to, half });
  it("same date clashes, except the two different halves", () => {
    expect(leavesClash(day(null), day(null))).toBe(true);
    expect(leavesClash(day("FIRST"), day("FIRST"))).toBe(true);
    expect(leavesClash(day("FIRST"), day("SECOND"))).toBe(false);
    expect(leavesClash(day("FIRST"), day(null, "2026-12-28", "2026-12-30"))).toBe(true);
    expect(leavesClash(day(null), day(null, "2026-12-30"))).toBe(false);
  });
});

describe("applyLeave", () => {
  const casual: LeaveDay = { type: "CASUAL", half: null };
  const half: LeaveDay = { type: "SICK", half: "FIRST" };
  const run = (codes: MonthCode[], leaves: [string, LeaveDay][]) =>
    applyLeave({ codes, dateKeys: ["2026-12-26", "2026-12-27", "2026-12-28", "2026-12-29"].slice(0, codes.length), todayKey: TODAY, off: new Set(["2026-12-28"]), leaves: new Map(leaves) });
  it("an absent day becomes leave and is no longer absent; Sundays and holidays stay as they are", () => {
    const r = run(["A", "–", "–", "A"], [["2026-12-26", casual], ["2026-12-27", casual], ["2026-12-28", casual]]);
    expect(r.codes).toEqual(["CL", "–", "–", "A"]);
    expect(r.used.CASUAL).toBe(1);
    expect(r.excusedAbsent).toBe(1);
  });
  it("coming to work wins over leave: the day keeps its code and no leave is used", () => {
    const r = run(["P"], [["2026-12-26", casual]]);
    expect(r).toMatchObject({ codes: ["P"], excusedAbsent: 0 });
    expect(r.used.CASUAL).toBe(0);
  });
  it("a half leave with a half day worked uses 0.5; not coming at all is still half absent", () => {
    expect(run(["H"], [["2026-12-26", half]])).toMatchObject({ codes: ["H"], used: { SICK: 0.5 }, excusedAbsent: 0 });
    expect(run(["A"], [["2026-12-26", half]])).toMatchObject({ codes: ["½SL"], used: { SICK: 0.5 }, excusedAbsent: 0.5 });
  });
  it("nobody without leave changes", () => {
    expect(applyLeave({ codes: ["A", "P"], dateKeys: ["2026-12-29", "2026-12-30"], todayKey: TODAY, off: new Set(), leaves: undefined }).codes).toEqual(["A", "P"]);
  });
});

describe("leaveByDay", () => {
  const d = (k: string) => new Date(`${k}T00:00:00Z`);
  it("spreads a leave over its days, cut to the asked range, per person", () => {
    const map = leaveByDay([{ userId: "a", type: "WFH", half: null, fromDate: d("2026-11-29"), toDate: d("2026-12-02") }], "2026-12-01", "2026-12-31");
    expect([...map.get("a")!.keys()]).toEqual(["2026-12-01", "2026-12-02"]);
    expect(map.get("b")).toBeUndefined();
    expect(leaveText({ type: "WFH", half: null })).toBe("Work from home");
  });
  it("both halves of one day make a full day", () => {
    const row = (half: "FIRST" | "SECOND") => ({ userId: "a", type: "CASUAL" as const, half, fromDate: d("2026-12-01"), toDate: d("2026-12-01") });
    expect(leaveByDay([row("FIRST"), row("SECOND")], "2026-12-01", "2026-12-31").get("a")!.get("2026-12-01")).toEqual({ type: "CASUAL", half: null });
  });
});
