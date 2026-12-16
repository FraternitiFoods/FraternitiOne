import { describe, expect, it } from "vitest";
import {
  EVENT_FLAGS, computeDay, dbDateOf, evaluateLocation, haversineM, isLate, isPhotoStale, isSunday, isTeleport,
  istClock, isValidDateKey, istDateKey, istMinutes, looksLikeJpeg, missedCount, needsReview, nextAction, openWindow, windowStatuses,
} from "./rules";

const site = { lat: 26.8467, lng: 80.9462, radiusM: 200 };

describe("haversine + location flags", () => {
  it("measures ~111 m for 0.001 degree of latitude", () => {
    const d = haversineM({ lat: 26.8467, lng: 80.9462 }, { lat: 26.8477, lng: 80.9462 });
    expect(d).toBeGreaterThan(105);
    expect(d).toBeLessThan(117);
  });
  it("inside the radius: no flag", () => {
    const r = evaluateLocation({ site, point: { lat: 26.8477, lng: 80.9462 }, accuracyM: 20, weakGpsAccuracyM: 100 });
    expect(r.flags).toEqual([]);
    expect(r.distanceM).toBeGreaterThan(100);
  });
  it("outside the radius and weak GPS are both flagged", () => {
    const r = evaluateLocation({ site, point: { lat: 26.86, lng: 80.9462 }, accuracyM: 150, weakGpsAccuracyM: 100 });
    expect(r.flags).toEqual([EVENT_FLAGS.WEAK_GPS, EVENT_FLAGS.OUTSIDE]);
  });
  it("site without GPS point, and no location at all", () => {
    expect(evaluateLocation({ site: null, point: { lat: 1, lng: 1 }, accuracyM: 10, weakGpsAccuracyM: 100 })).toEqual({ distanceM: null, flags: [EVENT_FLAGS.NO_SITE_GEO] });
    expect(evaluateLocation({ site, point: null, accuracyM: null, weakGpsAccuracyM: 100 })).toEqual({ distanceM: null, flags: [EVENT_FLAGS.NO_LOCATION] });
  });
});

describe("teleport", () => {
  const a = { lat: 26.8467, lng: 80.9462, at: new Date("2026-12-16T04:00:00Z") };
  it("no previous event, or GPS noise under 1 km: fine", () => {
    expect(isTeleport(null, a)).toBe(false);
    expect(isTeleport(a, { lat: 26.848, lng: 80.9462, at: new Date("2026-12-16T04:00:10Z") })).toBe(false);
  });
  it("~100 km in 10 minutes is impossible, 100 km in 3 hours is fine", () => {
    const far = { lat: 27.75, lng: 80.9462 };
    expect(isTeleport(a, { ...far, at: new Date("2026-12-16T04:10:00Z") })).toBe(true);
    expect(isTeleport(a, { ...far, at: new Date("2026-12-16T07:00:00Z") })).toBe(false);
  });
});

describe("IST dates", () => {
  it("rolls the date over at 00:00 IST (18:30 UTC), not at UTC midnight", () => {
    expect(istDateKey(new Date("2026-12-16T18:29:59Z"))).toBe("2026-12-16");
    expect(istDateKey(new Date("2026-12-16T18:30:00Z"))).toBe("2026-12-17");
    expect(istDateKey(new Date("2026-12-16T00:10:00Z"))).toBe("2026-12-16");
  });
  it("clock and minutes", () => {
    const t = new Date("2026-12-16T04:11:00Z"); // 09:41 IST
    expect(istMinutes(t)).toBe(9 * 60 + 41);
    expect(istClock(t)).toBe("09:41");
  });
  it("only real calendar dates are valid keys", () => {
    for (const ok of ["2026-12-16", "2028-02-29"]) expect(isValidDateKey(ok)).toBe(true);
    for (const bad of ["2026-13-40", "2026-02-30", "2026-12-1", "", null, 20261216, "2026-12-16T00:00"]) expect(isValidDateKey(bad)).toBe(false);
  });
  it("Sunday detection and db date", () => {
    expect(isSunday("2026-12-20")).toBe(true);
    expect(isSunday("2026-12-16")).toBe(false);
    expect(dbDateOf("2026-12-16").toISOString()).toBe("2026-12-16T00:00:00.000Z");
  });
});

describe("late and day type", () => {
  it("late only after shift start + grace", () => {
    expect(isLate(new Date("2026-12-16T04:00:00Z"), "09:30", 0)).toBe(false); // 09:30 exactly
    expect(isLate(new Date("2026-12-16T04:01:00Z"), "09:30", 0)).toBe(true);
    expect(isLate(new Date("2026-12-16T04:10:00Z"), "09:30", 15)).toBe(false);
  });
  it("full / half / short by hours", () => {
    const base = { checkIn: new Date("2026-12-16T04:00:00Z"), halfDayMinHours: 4, fullDayMinHours: 7 };
    expect(computeDay({ ...base, checkOut: new Date("2026-12-16T12:00:00Z") })).toEqual({ hoursWorked: 8, dayType: "FULL" });
    expect(computeDay({ ...base, checkOut: new Date("2026-12-16T09:00:00Z") }).dayType).toBe("HALF");
    expect(computeDay({ ...base, checkOut: new Date("2026-12-16T05:00:00Z") }).dayType).toBe("SHORT");
    expect(computeDay({ ...base, checkOut: new Date("2026-12-16T04:00:00Z") }).dayType).toBe("ABSENT");
  });
});

describe("review, next action, photo checks", () => {
  it("only serious flags queue a day for review", () => {
    expect(needsReview([EVENT_FLAGS.WEAK_GPS, EVENT_FLAGS.HOLIDAY_WORK])).toBe(false);
    expect(needsReview([EVENT_FLAGS.WEAK_GPS, EVENT_FLAGS.OUTSIDE])).toBe(true);
  });
  it("button state machine", () => {
    expect(nextAction(null)).toBe("CHECK_IN");
    expect(nextAction({ checkInAt: new Date(), checkOutAt: null })).toBe("CHECK_OUT");
    expect(nextAction({ checkInAt: new Date(), checkOutAt: new Date() })).toBe("DONE");
    expect(nextAction({ checkInAt: new Date(), checkOutAt: null }, true)).toBe("PRESENCE");
    expect(nextAction(null, true)).toBe("CHECK_IN");
    expect(nextAction({ checkInAt: new Date(), checkOutAt: new Date() }, true)).toBe("DONE");
  });
  it("stale fallback photo and jpeg magic bytes", () => {
    expect(isPhotoStale(null, 1_000_000)).toBe(false);
    expect(isPhotoStale(1_000_000 - 4 * 60_000, 1_000_000)).toBe(false);
    expect(isPhotoStale(1_000_000 - 6 * 60_000, 1_000_000)).toBe(true);
    expect(looksLikeJpeg(Uint8Array.from([0xff, 0xd8, 0xff, 0xe0]))).toBe(true);
    expect(looksLikeJpeg(Uint8Array.from([0x89, 0x50, 0x4e, 0x47]))).toBe(false);
  });
});

describe("presence windows", () => {
  const windows = [{ start: "12:00", end: "13:30" }, { start: "15:30", end: "17:00" }];
  const D = "2026-12-16";
  const at = (hhmm: string) => new Date(`${D}T${hhmm}:00+05:30`);
  const states = (o: { now: string; ci?: string | null; co?: string | null; idx?: number[] }) =>
    windowStatuses({ dateKey: D, now: at(o.now), windows, checkInAt: o.ci === null ? null : at(o.ci ?? "09:40"), checkOutAt: o.co ? at(o.co) : null, presenceIdx: o.idx ?? [] }).map((w) => w.state);

  it("before, inside and after the windows", () => {
    expect(states({ now: "11:00" })).toEqual(["UPCOMING", "UPCOMING"]);
    expect(states({ now: "12:30" })).toEqual(["OPEN", "UPCOMING"]);
    expect(states({ now: "14:00" })).toEqual(["MISSED", "UPCOMING"]);
    expect(states({ now: "18:00" })).toEqual(["MISSED", "MISSED"]);
  });
  it("a done presence check wins, whatever the time", () => {
    expect(states({ now: "12:30", idx: [0] })).toEqual(["DONE", "UPCOMING"]);
    expect(states({ now: "18:00", idx: [0, 1] })).toEqual(["DONE", "DONE"]);
    expect(missedCount(windowStatuses({ dateKey: D, now: at("18:00"), windows, checkInAt: at("09:40"), checkOutAt: null, presenceIdx: [1] }))).toBe(1);
  });
  it("only windows that start after check in count; leaving before a window ends excuses it", () => {
    expect(states({ now: "18:00", ci: "12:10" })).toEqual(["NOT_REQUIRED", "MISSED"]);
    expect(states({ now: "18:00", ci: "16:00" })).toEqual(["NOT_REQUIRED", "NOT_REQUIRED"]);
    expect(states({ now: "18:00", co: "13:00" })).toEqual(["NOT_REQUIRED", "NOT_REQUIRED"]);
    expect(states({ now: "18:00", co: "17:30" })).toEqual(["MISSED", "MISSED"]);
    expect(states({ now: "12:30", ci: null })).toEqual(["NOT_REQUIRED", "NOT_REQUIRED"]);
  });
  it("openWindow finds the one to act on", () => {
    expect(openWindow(windowStatuses({ dateKey: D, now: at("16:00"), windows, checkInAt: at("09:40"), checkOutAt: null, presenceIdx: [0] }))?.index).toBe(1);
    expect(openWindow(windowStatuses({ dateKey: D, now: at("14:00"), windows, checkInAt: at("09:40"), checkOutAt: null, presenceIdx: [] }))).toBeNull();
  });
});
