import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ due: vi.fn(), reminders: vi.fn(), summary: vi.fn(), accounts: vi.fn(), sheet: vi.fn(), holiday: vi.fn() }));
vi.mock("@/lib/db", () => ({ ensureDbAwake: async () => {}, db: { attHoliday: { findUnique: m.holiday } } }));
vi.mock("@/lib/attendance/settings", () => ({ getAttendanceSettings: async () => ({}) }));
vi.mock("@/lib/attendance/mail-schedule", () => ({ dueMails: m.due }));
vi.mock("@/lib/attendance/reminders", () => ({ sendReminders: m.reminders }));
vi.mock("@/lib/attendance/daily-summary", () => ({ sendDailySummary: m.summary }));
vi.mock("@/lib/attendance/accounts-report", () => ({ sendAccountsReport: m.accounts }));
vi.mock("@/lib/attendance/sheet-push", () => ({ pushAttendanceSheet: m.sheet }));

import type { NextRequest } from "next/server";
import { GET } from "./route";

const call = (auth?: string) => GET(new Request("https://x.test/api/cron/attendance-tick", { headers: auth ? { authorization: auth } : {} }) as unknown as NextRequest);

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.unstubAllEnvs();
  vi.stubEnv("SHEET_WEBHOOK_SECRET", "s3cret");
  vi.useFakeTimers({ now: new Date("2026-12-29T22:01:00+05:30"), toFake: ["Date"] });
  m.due.mockReturnValue([]);
});

describe("attendance tick", () => {
  it("refuses without the secret, with a wrong one, and when none is configured", async () => {
    expect((await call()).status).toBe(401);
    expect((await call("Bearer wrong!")).status).toBe(401);
    vi.stubEnv("SHEET_WEBHOOK_SECRET", "");
    expect((await call("Bearer ")).status).toBe(503);
    expect(m.sheet).not.toHaveBeenCalled();
  });

  it("sends what is due for the Indian date, then refreshes the sheet", async () => {
    m.due.mockReturnValue(["SUMMARY"]);
    expect((await call("Bearer s3cret")).status).toBe(200);
    expect(m.summary.mock.calls).toEqual([["2026-12-29", "SITE"], ["2026-12-29", "COMPANY"]]); // supervisors first
    expect(m.sheet).toHaveBeenCalledTimes(1); // the company sheet is not configured here
  });

  it("each side follows its own settings and its own holidays", async () => {
    m.holiday.mockImplementation(async (q: { where: { group_date: { group: string } } }) => (q.where.group_date.group === "COMPANY" ? { date: new Date() } : null));
    await call("Bearer s3cret");
    expect(m.due.mock.calls.map((c) => c[2])).toEqual([false, true]);
  });

  it("pushes the company sheet too once it is configured; its failure never makes the supervisors' tick repeat", async () => {
    vi.stubEnv("COMPANY_SHEET_WEBHOOK_URL", "https://sheet.test");
    vi.stubEnv("COMPANY_SHEET_WEBHOOK_SECRET", "other");
    m.sheet.mockImplementation(async (_now: Date, group: string) => {
      if (group === "COMPANY") throw new Error("down");
    });
    expect((await call("Bearer s3cret")).status).toBe(200);
    expect(m.sheet.mock.calls.map((c) => c[1])).toEqual(["SITE", "COMPANY"]);
  });

  it("a failed mail does not stop the sheet, and answers 502 so the script retries", async () => {
    m.due.mockReturnValue(["SUMMARY"]);
    m.summary.mockRejectedValue(new Error("down"));
    expect((await call("Bearer s3cret")).status).toBe(502);
    expect(m.sheet).toHaveBeenCalledTimes(1);
  });

  it("treats Sunday as a day off and leaves the sheet alone at 11 PM", async () => {
    vi.setSystemTime(new Date("2026-12-27T23:00:00+05:30"));
    await call("Bearer s3cret");
    expect(m.due.mock.calls[0][2]).toBe(true);
    expect(m.sheet).not.toHaveBeenCalled();
  });
});
