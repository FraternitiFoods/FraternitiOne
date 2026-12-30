import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ sendEmail: vi.fn(), users: vi.fn(), days: vi.fn(), update: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/email", () => ({ sendEmail: m.sendEmail }));
vi.mock("@/lib/db", () => ({ db: { user: { findMany: m.users }, attDay: { findMany: m.days }, attSetting: { update: m.update } } }));

import { sendReminders } from "./reminders";
import { buildReminder } from "./reminders-text";

const now = new Date("2026-12-29T08:00:00+05:30");
const user = (id: string, email: string) => ({ id, name: id, email, attSites: [{ site: { name: "Indore" } }] });

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("sendReminders", () => {
  it("asks only for real, active supervisors without a day today, skips placeholder emails, and stamps the day", async () => {
    m.users.mockResolvedValue([user("ravi", "ravi@x.in"), user("asha", "9999999999@supervisor.invalid")]);
    expect(await sendReminders("CHECK_IN", now)).toEqual({ sent: 1, noEmail: 1 });
    expect(m.users.mock.calls[0][0].where).toMatchObject({ role: "SITE_SUPERVISOR", isActive: true, isTestSupervisor: false });
    expect(m.sendEmail).toHaveBeenCalledTimes(1);
    expect(m.sendEmail.mock.calls[0][0]).toMatchObject({ to: ["ravi@x.in"], idempotencyKey: "att-CHECK_IN-2026-12-29-ravi" });
    expect(m.update.mock.calls[0][0].data).toEqual({ lastCheckInReminderFor: new Date("2026-12-29T00:00:00Z") });
  });

  it("one failure does not stop the others, and the day is not stamped so it is retried", async () => {
    m.users.mockResolvedValue([user("ravi", "ravi@x.in"), user("asha", "asha@x.in")]);
    m.sendEmail.mockRejectedValueOnce(new Error("down")).mockResolvedValueOnce(undefined);
    await expect(sendReminders("CHECK_IN", now)).rejects.toThrow("1 of 2");
    expect(m.sendEmail).toHaveBeenCalledTimes(2);
    expect(m.update).not.toHaveBeenCalled();
  });

  it("evening: only people who are still checked in, never test supervisors", async () => {
    m.days.mockResolvedValue([{ user: { id: "ravi", name: "Ravi", email: "ravi@x.in" }, site: { name: "Indore" } }]);
    await sendReminders("CHECK_OUT", now);
    expect(m.days.mock.calls[0][0].where).toMatchObject({ status: "OPEN", checkOutAt: null, user: { isTestSupervisor: false } });
    expect(m.sendEmail.mock.calls[0][0].subject).toContain("Check Out");
  });
});

describe("company employees", () => {
  const person = (id: string) => ({ id, name: id, email: `${id}@x.in`, attSites: [], attOffices: [{ office: { name: "Head Office" } }] });
  it("asks for switched-on people who are not on leave, uses its own mail keys and stamps its own settings row", async () => {
    m.users.mockResolvedValue([person("ravi")]);
    await sendReminders("CHECK_IN", now, "COMPANY");
    const day = new Date("2026-12-29T00:00:00Z");
    // A second-half leave still means "come in the morning", so only full-day and first-half leaves are left out.
    expect(m.users.mock.calls[0][0].where).toMatchObject({
      companyAttendance: true, isActive: true, isTestSupervisor: false,
      attLeaves: { none: { status: "APPROVED", fromDate: { lte: day }, toDate: { gte: day }, OR: [{ half: null }, { half: "FIRST" }] } },
    });
    expect(m.sendEmail.mock.calls[0][0].idempotencyKey).toBe("att-company-CHECK_IN-2026-12-29-ravi");
    expect(m.update.mock.calls[0][0].where).toEqual({ id: "company" });
  });
});

describe("buildReminder", () => {
  it("names the person and the site, and escapes the HTML", () => {
    const mail = buildReminder("CHECK_IN", { name: "<i>Ravi</i>", site: "Indore" });
    expect(mail.text).toContain("Site: Indore");
    expect(mail.html).toContain("&lt;i&gt;Ravi&lt;/i&gt; ji");
  });
});
