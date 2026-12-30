import { describe, expect, it } from "vitest";
import { COMPANY_DEFAULTS, dayWhere, isAttGroup, memberWhere, placeIdOf, placeKeyOf, settingsUpsert, wording } from "./groups";
import { computeDay, isLate } from "./rules";

describe("groups", () => {
  it("every people and day filter names its own group, so the two never mix", () => {
    expect(memberWhere("SITE")).toEqual({ role: "SITE_SUPERVISOR", isTestSupervisor: false });
    expect(memberWhere("COMPANY")).toEqual({ companyAttendance: true, role: { not: "SITE_SUPERVISOR" }, isTestSupervisor: false });
    expect(dayWhere("SITE").group).toBe("SITE");
    expect(dayWhere("COMPANY").group).toBe("COMPANY");
    expect(dayWhere("COMPANY", true)).toEqual({ group: "COMPANY" });
  });
  it("only the two exact names are groups", () => {
    expect(["SITE", "COMPANY", "site", "", null, undefined].map(isAttGroup)).toEqual([true, true, false, false, false, false]);
  });
  it("company settings start with every email off", () => {
    expect(settingsUpsert("COMPANY").where).toEqual({ id: "company" });
    expect(settingsUpsert("SITE")).toEqual({ where: { id: "default" }, create: { id: "default" }, update: {} });
    expect([COMPANY_DEFAULTS.summaryEnabled, COMPANY_DEFAULTS.remindersEnabled, COMPANY_DEFAULTS.accountsReportEnabled]).toEqual([false, false, false]);
  });
  it("company hours: late after 11:00, 8 h is a full day, 4 h a half day", () => {
    const { shiftStart, lateAfterMinutes, halfDayMinHours, fullDayMinHours } = COMPANY_DEFAULTS;
    const at = (t: string) => new Date(`2026-12-30T${t}:00+05:30`);
    expect(isLate(at("11:00"), shiftStart, lateAfterMinutes)).toBe(false);
    expect(isLate(at("11:01"), shiftStart, lateAfterMinutes)).toBe(true);
    const type = (out: string) => computeDay({ checkIn: at("10:00"), checkOut: at(out), halfDayMinHours, fullDayMinHours }).dayType;
    expect([type("18:00"), type("17:59"), type("14:00"), type("13:59")]).toEqual(["FULL", "HALF", "HALF", "SHORT"]);
  });
  it("turns supervisor wording into employee wording and leaves the site side alone", () => {
    expect(wording("SITE", "Outside site")).toBe("Outside site");
    expect(wording("COMPANY", "Outside site")).toBe("Outside office");
    expect(wording("COMPANY", "On site")).toBe("At work");
    expect(wording("COMPANY", "One supervisor = one phone")).toBe("One employee = one phone");
    expect(wording("COMPANY", "Site location not set")).toBe("Office location not set");
  });
  it("an office is keyed like every other saved place", () => {
    expect(placeKeyOf({ siteId: "s1", officeId: null })).toBe("s1");
    expect(placeKeyOf({ siteId: null, officeId: "o1" })).toBe("place:o1");
    expect(placeIdOf({ siteId: null, officeId: "o1" })).toBe("o1");
  });
});
