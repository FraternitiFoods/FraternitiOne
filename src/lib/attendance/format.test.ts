import { describe, expect, it } from "vitest";
import { monthTip } from "./admin-rules";
import { clock12, dayNotes, dayStatus, formatHours, hourLabel, niceMonth, type DayTextInput } from "./format";

const day = (over: Partial<DayTextInput> = {}): DayTextInput => ({ status: "COMPLETE", reviewStatus: "OK", dayType: "FULL", late: false, flags: [], ...over });
const ist = (t: string) => new Date(`2026-12-28T${t}:00+05:30`);

describe("time wording", () => {
  it("formats hours", () => {
    expect(formatHours(6.25)).toBe("6h 15 mins");
    expect(formatHours(0.32)).toBe("19 mins");
    expect(formatHours(8)).toBe("8h 0 mins");
    expect(formatHours(1.0167)).toBe("1h 1 min");
    expect(formatHours(7.999)).toBe("8h 0 mins"); // never "7h 60 mins"
  });
  it("formats IST clock times", () => {
    expect(clock12(ist("16:15"))).toBe("4:15 PM");
    expect(clock12(ist("00:05"))).toBe("12:05 AM");
    expect(clock12(ist("12:00"))).toBe("12:00 PM");
    expect([hourLabel(8), hourLabel(12), hourLabel(22)]).toEqual(["8 AM", "12 PM", "10 PM"]);
    expect(niceMonth("2026-12")).toBe("December 2026");
  });
});

describe("dayStatus / dayNotes", () => {
  it("uses one plain word per state; a rejected day stays rejected", () => {
    expect(dayStatus(day())).toBe("Done");
    expect(dayStatus(day({ status: "OPEN", reviewStatus: "PENDING" }))).toBe("On site");
    expect(dayStatus(day({ status: "NO_CHECKOUT", reviewStatus: "PENDING" }))).toBe("No check out");
    expect(dayStatus(day({ reviewStatus: "PENDING" }))).toBe("Needs checking");
    expect(dayStatus(day({ status: "NO_CHECKOUT", reviewStatus: "REJECTED" }))).toBe("Rejected");
  });
  it("joins the notes and does not repeat the missing check out", () => {
    expect(dayNotes(day({ late: true, dayType: "HALF", flags: ["No checkout", "Outside site"] }))).toBe("Late, half day, was away from the site");
    expect(dayNotes(day())).toBe("");
  });
});

describe("monthTip", () => {
  const base = { status: "COMPLETE", checkInAt: ist("16:15"), checkOutAt: ist("18:54"), hoursWorked: 2.65 };
  it("shows hours and both times", () => expect(monthTip(base)).toBe("2h 39 mins\nIn 4:15 PM, Out 6:54 PM"));
  it("explains a day without a check out", () => {
    expect(monthTip({ ...base, status: "OPEN", checkOutAt: null, hoursWorked: null })).toBe("Still on site\nIn 4:15 PM");
    expect(monthTip({ ...base, status: "NO_CHECKOUT", checkOutAt: null, hoursWorked: null })).toBe("No check out\nIn 4:15 PM");
  });
  it("says nothing when there was no check in", () => expect(monthTip(null)).toBe(""));
});
