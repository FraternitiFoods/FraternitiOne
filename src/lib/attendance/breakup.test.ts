import { describe, expect, it } from "vitest";
import { monthTip } from "./admin-rules";
import { breakupLines, computeBreakup, hhmm, readBreakup, type BreakupInput, type BreakupPoint } from "./breakup";

const A = { key: "a", name: "Site A", lat: 26, lng: 80, radiusM: 200 };
const B = { key: "b", name: "Site B", lat: 26.1, lng: 80, radiusM: 200 };
const AWAY = { lat: 26.05, lng: 80 };
const at = (min: number) => new Date(Date.UTC(2026, 11, 30, 4, 0) + min * 60_000);
/** A point every 5 minutes from `from` up to (not including) `to`. */
const stay = (where: { lat: number; lng: number }, from: number, to: number, accuracyM = 20): BreakupPoint[] =>
  Array.from({ length: Math.ceil((to - from) / 5) }, (_, i) => ({ lat: where.lat, lng: where.lng, accuracyM, at: at(from + i * 5) }));
const run = (points: BreakupPoint[], over: Partial<BreakupInput> = {}) => computeBreakup({ own: A, places: [A, B], points, from: at(0), to: at(120), gapMinutes: 20, hoursWorked: 2, ...over });

describe("computeBreakup", () => {
  it("splits the day between the own site, another site and away", () => {
    expect(run([...stay(A, 0, 60), ...stay(AWAY, 60, 80), ...stay(B, 80, 120)])).toEqual({ own: { name: "Site A", min: 60 }, others: [{ name: "Site B", min: 40 }], away: 20, noSignal: 0 });
  });
  it("a silence longer than the limit is No signal, a shorter one belongs to the place before it", () => {
    expect(run([...stay(A, 0, 30), ...stay(A, 60, 120)])).toMatchObject({ own: { min: 85 }, noSignal: 35 });
    expect(run([...stay(A, 0, 30), ...stay(A, 45, 120)])).toMatchObject({ own: { min: 120 }, noSignal: 0 });
  });
  it("counts silence before the first and after the last point", () => {
    expect(run(stay(A, 30, 65))).toMatchObject({ own: { min: 30 }, noSignal: 90 });
  });
  it("ignores a short jump out only when the same place is on both sides", () => {
    expect(run([...stay(A, 0, 60), ...stay(AWAY, 60, 65), ...stay(A, 65, 120)])).toMatchObject({ own: { min: 120 }, away: 0 });
    expect(run([...stay(A, 0, 60), ...stay(AWAY, 60, 70), ...stay(A, 70, 120)])).toMatchObject({ own: { min: 110 }, away: 10 });
    expect(run([...stay(A, 0, 60), ...stay(AWAY, 60, 65), ...stay(B, 65, 120)])).toMatchObject({ own: { min: 60 }, away: 5 });
  });
  it("does not use very inaccurate points, and allows for GPS error at the own site", () => {
    expect(run([...stay(A, 0, 60), ...stay(AWAY, 60, 120, 900)])).toMatchObject({ own: { min: 55 }, away: 0, noSignal: 65 });
    expect(run(stay({ lat: 26.0025, lng: 80 }, 0, 120, 100))).toMatchObject({ own: { min: 120 }, away: 0 }); // 278 m, +/- 100 m
  });
  it("no points at all is No signal for the whole day", () => {
    expect(run([])).toEqual({ own: { name: "Site A", min: 0 }, others: [], away: 0, noSignal: 120 });
  });
  it("a day without check out ends at its last point; with nothing to count it is null", () => {
    expect(run(stay(A, 0, 65), { to: null, hoursWorked: null })).toMatchObject({ own: { min: 60 }, noSignal: 0 });
    expect(run([], { to: null, hoursWorked: null })).toBeNull();
  });
  it("leaves out points outside the day's times (changed by the Admin)", () => {
    expect(run([...stay(AWAY, -60, 0), ...stay(A, 0, 120), ...stay(B, 125, 200)])).toMatchObject({ own: { min: 120 }, others: [], away: 0 });
  });
  it("always adds up to the hours of the day", () => {
    const secs = (s: number, w: { lat: number; lng: number }) => ({ ...w, accuracyM: 5, at: new Date(at(0).getTime() + s * 1000) });
    const b = run([secs(0, A), secs(1000, AWAY), secs(2000, B), secs(3000, AWAY)], { to: new Date(at(0).getTime() + 3999_000), hoursWorked: 1.11 })!;
    expect(b.own.min + b.others.reduce((a, o) => a + o.min, 0) + b.away + b.noSignal).toBe(67);
  });
});

describe("text", () => {
  const b = { own: { name: "Site A", min: 310 }, others: [{ name: "Site B", min: 80 }], away: 94, noSignal: 0 };
  it("lists only the parts that are not zero", () => {
    expect(breakupLines(b)).toEqual(["Site A: 5h 10 mins", "Site B: 1h 20 mins", "Away: 1h 34 mins"]);
    expect(breakupLines(null)).toEqual([]);
    expect(hhmm(65)).toBe("01:05");
  });
  it("is part of the month hover", () => {
    const day = { status: "COMPLETE", checkInAt: at(0), checkOutAt: at(484), hoursWorked: 484 / 60 };
    expect(monthTip(day, undefined, b)).toBe("8h 4 mins\nIn 9:30 AM, Out 5:34 PM\nSite A: 5h 10 mins\nSite B: 1h 20 mins\nAway: 1h 34 mins");
  });
  it("reads a saved `false` as not known", () => {
    expect(readBreakup(false)).toBeNull();
    expect(readBreakup(b)).toEqual(b);
  });
});
