import { describe, expect, it } from "vitest";
import { dueMails, previousMonth, type MailSettings } from "./mail-schedule";

const s = (over: Partial<MailSettings> = {}): MailSettings => ({
  summaryEnabled: true, summaryHour: 22, summaryEmails: ["o@x.in"], lastSummaryFor: null,
  remindersEnabled: true, checkInReminderHour: 8, checkOutReminderHour: 20, lastCheckInReminderFor: null, lastCheckOutReminderFor: null,
  accountsReportEnabled: true, accountsEmails: ["a@x.in"], lastAccountsReportFor: null,
  ...over,
});
const at = (day: string, time: string) => new Date(`${day}T${time}:00+05:30`);
const d = (key: string) => new Date(`${key}T00:00:00Z`);
const TUE = "2026-12-29";

describe("dueMails", () => {
  it("sends each mail at its hour and nothing in between", () => {
    expect(dueMails(s(), at(TUE, "07:59"), false)).toEqual([]);
    expect(dueMails(s(), at(TUE, "08:00"), false)).toEqual(["CHECK_IN"]);
    expect(dueMails(s(), at(TUE, "13:00"), false)).toEqual([]);
    expect(dueMails(s(), at(TUE, "20:00"), false)).toEqual(["CHECK_OUT"]);
    expect(dueMails(s(), at(TUE, "22:00"), false)).toEqual(["SUMMARY"]);
  });

  it("never sends twice on a day, and sends again the next day", () => {
    const done = s({ lastCheckInReminderFor: d(TUE), lastCheckOutReminderFor: d(TUE), lastSummaryFor: d(TUE) });
    expect(dueMails(done, at(TUE, "08:05"), false)).toEqual([]);
    expect(dueMails(done, at(TUE, "20:05"), false)).toEqual([]);
    expect(dueMails(done, at(TUE, "22:05"), false)).toEqual([]);
    expect(dueMails(done, at("2026-12-30", "08:00"), false)).toEqual(["CHECK_IN"]);
  });

  it("retries a failed reminder for 2 hours, then drops it; the report can still go out later", () => {
    expect(dueMails(s(), at(TUE, "09:55"), false)).toEqual(["CHECK_IN"]);
    expect(dueMails(s(), at(TUE, "10:00"), false)).toEqual([]);
    expect(dueMails(s(), at(TUE, "23:00"), false)).toEqual(["SUMMARY"]);
  });

  it("Sunday/holiday: no morning reminder, but the evening one still goes to whoever checked in", () => {
    expect(dueMails(s(), at("2026-12-27", "08:00"), true)).toEqual([]);
    expect(dueMails(s(), at("2026-12-27", "20:00"), true)).toEqual(["CHECK_OUT"]);
  });

  it("respects the switches, the chosen hours and an empty list", () => {
    expect(dueMails(s({ remindersEnabled: false }), at(TUE, "08:00"), false)).toEqual([]);
    expect(dueMails(s({ summaryEnabled: false }), at(TUE, "22:00"), false)).toEqual([]);
    expect(dueMails(s({ summaryEmails: [] }), at(TUE, "22:00"), false)).toEqual([]);
    expect(dueMails(s({ summaryHour: 21 }), at(TUE, "21:00"), false)).toEqual(["CHECK_OUT", "SUMMARY"]);
  });

  it("Accounts: from the 1st 9 AM, once per month, retried until the 5th, across the new year", () => {
    expect(dueMails(s(), at("2027-01-01", "08:00"), true)).toEqual([]);
    expect(dueMails(s(), at("2027-01-01", "11:00"), true)).toEqual(["ACCOUNTS"]);
    expect(dueMails(s({ lastAccountsReportFor: d("2026-12-01") }), at("2027-01-01", "11:00"), true)).toEqual([]);
    expect(dueMails(s({ lastAccountsReportFor: d("2026-11-01") }), at("2027-01-05", "11:00"), false)).toEqual(["ACCOUNTS"]);
    expect(dueMails(s(), at("2027-01-06", "11:00"), false)).toEqual([]);
    expect(dueMails(s({ accountsReportEnabled: false }), at("2027-01-01", "11:00"), true)).toEqual([]);
  });

  it("uses the Indian date, not the UTC one", () => {
    // 1 Jan 2027 06:00 IST is still 31 Dec in UTC.
    expect(dueMails(s({ summaryHour: 6 }), at("2027-01-01", "06:00"), false)).toEqual(["SUMMARY"]);
    expect(dueMails(s({ summaryHour: 6, lastSummaryFor: d("2026-12-31") }), at("2027-01-01", "06:00"), false)).toEqual(["SUMMARY"]);
  });
});

describe("previousMonth", () => {
  it("crosses the year", () => {
    expect(previousMonth("2027-01-01")).toBe("2026-12");
    expect(previousMonth("2026-03-31")).toBe("2026-02");
  });
});
