import { describe, expect, it } from "vitest";
import { dayFlags, dayStrip, isMonthKey, monthCell, monthDateKeys, monthTotals } from "./admin-rules";
import { windowStatuses } from "./rules";

const windows = [{ start: "12:00", end: "13:30" }, { start: "15:30", end: "17:00" }];
const D = "2026-12-16";
const at = (hhmm: string) => new Date(`${D}T${hhmm}:00+05:30`);
const statuses = (idx: number[]) => windowStatuses({ dateKey: D, now: at("18:00"), windows, checkInAt: at("09:40"), checkOutAt: at("17:30"), presenceIdx: idx });

describe("day flags and strip", () => {
  it("merges event flags with read-time ones, without duplicates", () => {
    const events = [
      { type: "CHECK_IN" as const, flags: ["Weak GPS"], windowIndex: null, serverTime: at("09:40") },
      { type: "CHECK_OUT" as const, flags: ["Weak GPS", "Outside site"], windowIndex: null, serverTime: at("17:30") },
    ];
    expect(dayFlags({ status: "COMPLETE", events, statuses: statuses([0, 1]) }).sort()).toEqual(["Outside site", "Weak GPS"]);
    expect(dayFlags({ status: "NO_CHECKOUT", events: [], statuses: statuses([0]) }).sort()).toEqual(["Missed presence check", "No checkout"]);
  });
  it("shows CI / PC / CO like the plan", () => {
    const strip = dayStrip({ checkInAt: at("09:41"), checkOutAt: at("18:05"), statuses: statuses([0]) });
    expect(strip.map((s) => s.label)).toEqual(["CI 09:41", "PC1 ✓", "PC2 ✗", "CO 18:05"]);
    expect(strip.map((s) => s.state)).toEqual(["ok", "ok", "bad", "ok"]);
  });
});

describe("month grid", () => {
  const base = { status: "COMPLETE", late: false, reviewStatus: "OK" };
  it("codes a day by type, lateness and review state", () => {
    const cell = (day: Parameters<typeof monthCell>[0]["day"]) => monthCell({ day, dateKey: "2026-12-10", todayKey: "2026-12-16", off: false });
    expect(cell({ ...base, dayType: "FULL" })).toBe("P");
    expect(cell({ ...base, dayType: "FULL", late: true })).toBe("L");
    expect(cell({ ...base, dayType: "HALF" })).toBe("H");
    expect(cell({ ...base, dayType: "SHORT" })).toBe("S");
    expect(cell({ ...base, status: "NO_CHECKOUT", dayType: null })).toBe("N");
    expect(cell({ ...base, status: "OPEN", dayType: null })).toBe("…");
    expect(cell({ ...base, dayType: "FULL", reviewStatus: "REJECTED" })).toBe("R");
  });
  it("no day: absent on a working day, dash on an off day, blank for today and the future", () => {
    const empty = (dateKey: string, off: boolean) => monthCell({ day: null, dateKey, todayKey: "2026-12-16", off });
    expect(empty("2026-12-10", false)).toBe("A");
    expect(empty("2026-12-13", true)).toBe("–");
    expect(empty("2026-12-16", false)).toBe("");
    // Before the supervisor's account existed: blank (not Absent, not a dash); from the join day on it counts.
    const joined = (dateKey: string) => monthCell({ day: null, dateKey, todayKey: "2026-12-16", off: false, joinedKey: "2026-12-10" });
    expect(joined("2026-12-09")).toBe("");
    expect(joined("2026-12-10")).toBe("A");
    expect(empty("2026-12-20", false)).toBe("");
  });
  it("totals count half days as 0.5", () => {
    expect(monthTotals(["P", "L", "H", "A", "R", "N", "–", ""])).toEqual({ presentDays: 2.5, late: 1, absent: 2, toReview: 1 });
  });
  it("month keys", () => {
    expect(monthDateKeys("2026-02")).toHaveLength(28);
    expect(monthDateKeys("2026-12")[30]).toBe("2026-12-31");
    expect(isMonthKey("2026-12") && !isMonthKey("2026-13") && !isMonthKey("2026-1")).toBe(true);
  });
});
