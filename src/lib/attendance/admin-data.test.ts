import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ days: vi.fn(), users: vi.fn(), count: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("./settings", () => ({ getAttendanceSettings: async () => ({ presenceWindows: [], liveTrackingEnabled: false, signalGapFlagMinutes: 20 }) }));
vi.mock("@/lib/db", () => ({ db: { attDay: { findMany: m.days, count: m.count }, user: { findMany: m.users }, attHoliday: { findMany: async () => [] }, attSetting: { findUnique: async () => null } } }));

import { countPendingReview, getDaysBetween, getDaysFor, getMonthGrid, getReviewQueue } from "./admin-data";

const REAL = { role: "SITE_SUPERVISOR", isTestSupervisor: false };

beforeEach(() => {
  vi.clearAllMocks();
  m.days.mockResolvedValue([]);
  m.users.mockResolvedValue([]);
  m.count.mockResolvedValue(0);
});

describe("test supervisors", () => {
  it("are left out by default everywhere the sheet, emails and exports read from", async () => {
    await getDaysFor("2026-12-28");
    await getDaysBetween("2026-12-01", "2026-12-28");
    await getReviewQueue();
    await countPendingReview();
    for (const [arg] of [...m.days.mock.calls, ...m.count.mock.calls]) expect(arg.where.user).toEqual(REAL);
    await getMonthGrid("2026-12", "2026-12-28");
    for (const [arg] of m.users.mock.calls) expect(arg.where).toMatchObject(REAL);
  });

  it("appear, marked as test, only when a page asks for them", async () => {
    m.users.mockResolvedValue([{ id: "u1", name: "Steph", isTestSupervisor: true, createdAt: new Date("2026-12-01"), attSites: [] }]);
    const { notYet } = await getDaysFor("2026-12-28", undefined, { includeTest: true });
    expect(m.days.mock.calls[0][0].where.user).toBeUndefined();
    expect(m.users.mock.calls[0][0].where.isTestSupervisor).toBeUndefined();
    expect(notYet[0].name).toBe("Steph (test)");
  });
});
