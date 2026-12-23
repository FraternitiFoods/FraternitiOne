import { describe, expect, it } from "vitest";
import { autostartHelp, isOutdated, isStepDone, needsAutostartStep, nextStep, SETUP_ORDER, trackerHealthLine } from "./tracker-setup";

const none = { location: false, gpsOn: false, notifications: false, batteryUnrestricted: false, background: false };
const all = { location: true, gpsOn: true, notifications: true, batteryUnrestricted: true, background: true };

describe("setup order", () => {
  it("asks location first, \"allow all the time\" last (it has no popup, only a Settings screen)", () => {
    expect(SETUP_ORDER[0]).toBe("location");
    expect(SETUP_ORDER[SETUP_ORDER.length - 1]).toBe("background");
    expect(SETUP_ORDER.indexOf("battery")).toBeLessThan(SETUP_ORDER.indexOf("background"));
  });
  it("asks for background only when the other four are done", () => {
    expect(nextStep({ ...all, background: false })).toBe("background");
    expect(nextStep({ ...all, background: false, batteryUnrestricted: false })).toBe("battery");
    expect(isStepDone("background", { ...all, background: false })).toBe(false);
    expect(isStepDone("background", all)).toBe(true);
  });
  it("returns the first step that is not done", () => {
    expect(nextStep(none)).toBe("location");
    expect(nextStep({ ...none, location: true })).toBe("gps");
    expect(nextStep({ ...all, notifications: false })).toBe("notifications");
    expect(nextStep(all)).toBeNull();
  });
  it("can skip a step the supervisor refused, so the chain does not loop", () => {
    expect(nextStep(none, ["location"])).toBe("gps");
  });
  it("reads each flag", () => {
    expect(isStepDone("battery", { ...all, batteryUnrestricted: false })).toBe(false);
    expect(isStepDone("gps", all)).toBe(true);
  });
});

describe("needsAutostartStep", () => {
  it("is true for the brands with their own battery killer", () => {
    for (const m of ["vivo", "Vivo", "OPPO", "realme", "OnePlus", "Xiaomi", "Redmi", "POCO", "HUAWEI", "HONOR", "iQOO"]) expect(needsAutostartStep(m)).toBe(true);
  });
  it("is false for Samsung, Google, unknown and empty", () => {
    for (const m of ["samsung", "Google", "motorola", "", null, undefined]) expect(needsAutostartStep(m)).toBe(false);
  });
  it("has help text for every brand and a generic fallback", () => {
    expect(autostartHelp("vivo").en).toContain("i Manager");
    expect(autostartHelp("Xiaomi").en).toContain("Autostart");
    expect(autostartHelp("realme").en).toContain("Auto launch");
    expect(autostartHelp("huawei").en).toContain("Auto-start");
  });
});

describe("isOutdated", () => {
  it("compares version codes", () => {
    expect(isOutdated(1, 2)).toBe(true);
    expect(isOutdated(2, 2)).toBe(false);
    expect(isOutdated(3, 2)).toBe(false);
  });
  it("never nags when a side is unknown", () => {
    expect(isOutdated(null, 2)).toBe(false);
    expect(isOutdated(1, undefined)).toBe(false);
    expect(isOutdated(0, 2)).toBe(false);
  });
});

describe("trackerHealthLine", () => {
  const now = Date.parse("2026-12-22T10:00:00Z");
  const base = { lastFixAt: now - 60_000, lastSendAt: now - 30_000, queued: 0, lastError: "" };
  it("is ok with a recent fix and nothing queued", () => {
    expect(trackerHealthLine(base, now).tone).toBe("ok");
  });
  it("warns when there has never been a fix", () => {
    const r = trackerHealthLine({ ...base, lastFixAt: 0 }, now);
    expect(r.tone).toBe("warn");
    expect(r.en).toContain("No GPS signal yet");
  });
  it("warns when the fix is old", () => {
    expect(trackerHealthLine({ ...base, lastFixAt: now - 7 * 60_000 }, now).en).toContain("7 min");
  });
  it("warns when points wait for internet", () => {
    expect(trackerHealthLine({ ...base, queued: 4 }, now).en).toContain("4 points");
  });
});
