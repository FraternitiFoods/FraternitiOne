import { describe, expect, it } from "vitest";
import { parseGeoInput, parseMailSettingsInput, parseManualGeoInput, parsePlaceInput, parseSettingsInput, parseSupervisorInput } from "./input";

const geo = { siteId: "s1", lat: "26.8467", lng: "80.9462", accuracyM: "12.4", radiusM: "200" };

describe("parseGeoInput", () => {
  it("accepts a good fix", () => {
    const r = parseGeoInput(geo);
    expect(r.ok && r.data.radiusM).toBe(200);
  });
  it("rejects weak GPS, bad radius, missing location and the (0,0) no-fix value", () => {
    expect(parseGeoInput({ ...geo, accuracyM: "80" }).ok).toBe(false);
    expect(parseGeoInput({ ...geo, radiusM: "50" }).ok).toBe(false);
    expect(parseGeoInput({ ...geo, radiusM: "900" }).ok).toBe(false);
    expect(parseGeoInput({ ...geo, lat: "" }).ok).toBe(false);
    expect(parseGeoInput({ ...geo, lat: "0", lng: "0" }).ok).toBe(false);
    expect(parseGeoInput({ ...geo, lat: "91" }).ok).toBe(false);
  });
});

const settings = {
  shiftStart: "09:30", lateAfterMinutes: 0, halfDayMinHours: 4, fullDayMinHours: 7, radiusDefaultM: 200, weakGpsAccuracyM: 100,
  photoRetentionDays: 90, selfieRequired: true, deviceLock: true, allowWithoutLocation: false, adminCanMark: false,
  presenceWindows: [{ start: "15:30", end: "17:00" }, { start: "12:00", end: "13:30" }],
};

describe("parseSettingsInput", () => {
  it("accepts defaults and sorts windows", () => {
    const r = parseSettingsInput(settings);
    expect(r.ok && r.data.presenceWindows?.[0].start).toBe("12:00");
  });
  it("never writes the presence windows when they are left out", () => {
    const r = parseSettingsInput({ ...settings, presenceWindows: undefined });
    expect(r.ok && r.data.presenceWindows).toBeUndefined();
    expect(parseSettingsInput({ ...settings, presenceWindows: undefined, halfDayMinHours: 8 }).ok).toBe(false);
  });
  it("rejects overlapping, reversed or malformed windows and half > full", () => {
    expect(parseSettingsInput({ ...settings, presenceWindows: [{ start: "12:00", end: "14:00" }, { start: "13:00", end: "15:00" }] }).ok).toBe(false);
    expect(parseSettingsInput({ ...settings, presenceWindows: [{ start: "14:00", end: "13:00" }] }).ok).toBe(false);
    expect(parseSettingsInput({ ...settings, presenceWindows: [{ start: "1pm", end: "2pm" }] }).ok).toBe(false);
    expect(parseSettingsInput({ ...settings, halfDayMinHours: 8 }).ok).toBe(false);
  });
});

describe("parseSupervisorInput", () => {
  it("normalizes the mobile and de-duplicates sites", () => {
    const r = parseSupervisorInput({ name: " Ramesh ", mobile: "+91 98765 43210", password: "abcd1234", siteIds: ["a", "a", "b"] });
    expect(r.ok && r.data.mobile).toBe("9876543210");
    expect(r.ok && r.data.siteIds).toEqual(["a", "b"]);
    expect(r.ok && r.data.name).toBe("Ramesh");
  });
  it("rejects bad mobile, short password, no site", () => {
    const base = { name: "R", mobile: "9876543210", password: "abcd1234", siteIds: ["a"] };
    expect(parseSupervisorInput({ ...base, mobile: "123" }).ok).toBe(false);
    expect(parseSupervisorInput({ ...base, password: "short" }).ok).toBe(false);
    expect(parseSupervisorInput({ ...base, siteIds: [] }).ok).toBe(false);
  });
});

describe("parseManualGeoInput", () => {
  it("accepts a pasted point without any GPS accuracy", () => {
    const r = parseManualGeoInput({ siteId: "s1", lat: 22.7196, lng: 75.8577, radiusM: "200" });
    expect(r.ok && r.data.radiusM).toBe(200);
  });
  it("still checks range, radius and (0,0)", () => {
    expect(parseManualGeoInput({ siteId: "s1", lat: 95, lng: 75, radiusM: 200 }).ok).toBe(false);
    expect(parseManualGeoInput({ siteId: "s1", lat: 22, lng: 75, radiusM: 50 }).ok).toBe(false);
    expect(parseManualGeoInput({ siteId: "s1", lat: 0, lng: 0, radiusM: 200 }).ok).toBe(false);
  });
});

describe("parseMailSettingsInput", () => {
  const summary = { summaryEnabled: true, summaryHour: 22, summaryEmails: ["Admin@Fraterniti.co.in", "admin@fraterniti.co.in"] };
  const reminders = { remindersEnabled: true, checkInReminderHour: 8, checkOutReminderHour: 20 };
  it("returns only the fields of its own card", () => {
    const r = parseMailSettingsInput("SUMMARY", { ...summary, accountsEmails: ["x@y.co"], adminCanMark: true });
    expect(r.ok && r.data).toEqual({ summaryEnabled: true, summaryHour: 22, summaryEmails: ["admin@fraterniti.co.in"] });
  });
  it("checks addresses, hours and the order of the reminders", () => {
    expect(parseMailSettingsInput("SUMMARY", { ...summary, summaryEmails: ["nope"] }).ok).toBe(false);
    expect(parseMailSettingsInput("SUMMARY", { ...summary, summaryHour: 23 }).ok).toBe(true);
    expect(parseMailSettingsInput("SUMMARY", { ...summary, summaryHour: 24 }).ok).toBe(false);
    expect(parseMailSettingsInput("SUMMARY", { ...summary, summaryHour: 5 }).ok).toBe(false);
    expect(parseMailSettingsInput("REMINDERS", reminders).ok).toBe(true);
    expect(parseMailSettingsInput("REMINDERS", { ...reminders, checkInReminderHour: 20 }).ok).toBe(false);
    expect(parseMailSettingsInput("ACCOUNTS", { accountsReportEnabled: true, accountsEmails: ["nope"] }).ok).toBe(false);
  });
  it("rejects an unknown card", () => {
    expect(parseMailSettingsInput("toString", {}).ok).toBe(false);
    expect(parseMailSettingsInput(null, {}).ok).toBe(false);
  });
});

describe("parsePlaceInput", () => {
  const point = { lat: 26.8, lng: 80.9, accuracyM: 12 };
  it("accepts a GPS point, a pasted point, and a rename without a new point", () => {
    const r = parsePlaceInput({ id: null, name: " Head Office ", radiusM: "150", point });
    expect(r.ok && r.data).toMatchObject({ name: "Head Office", radiusM: 150 });
    expect(parsePlaceInput({ id: null, name: "A", radiusM: 150, point: { ...point, accuracyM: null } }).ok).toBe(true);
    expect(parsePlaceInput({ id: "p1", name: "B", radiusM: 150, point: null }).ok).toBe(true);
  });
  it("rejects no name, no point on a new place, weak GPS, a bad radius and (0,0)", () => {
    expect(parsePlaceInput({ id: null, name: " ", radiusM: 150, point }).ok).toBe(false);
    expect(parsePlaceInput({ id: null, name: "A", radiusM: 150, point: null }).ok).toBe(false);
    expect(parsePlaceInput({ id: null, name: "A", radiusM: 150, point: { ...point, accuracyM: 80 } }).ok).toBe(false);
    expect(parsePlaceInput({ id: null, name: "A", radiusM: 50, point }).ok).toBe(false);
    expect(parsePlaceInput({ id: null, name: "A", radiusM: 150, point: { lat: 0, lng: 0, accuracyM: null } }).ok).toBe(false);
  });
});
