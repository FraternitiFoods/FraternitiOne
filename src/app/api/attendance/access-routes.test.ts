import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";

/** Management may open company selfies and routes, but never a supervisor's, even with a guessed id or a wrong address. */
const m = vi.hoisted(() => ({ user: vi.fn(), event: vi.fn(), day: vi.fn(), photo: vi.fn(), rows: vi.fn(), route: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/session", () => ({ getCurrentUser: m.user }));
vi.mock("@/lib/db", () => ({ ensureDbAwake: async () => {}, db: { attEvent: { findUnique: m.event }, attDay: { findFirst: m.day } } }));
vi.mock("@/lib/attendance/photo-storage", () => ({ viewAttendancePhoto: m.photo }));
vi.mock("@/lib/attendance/live-data", () => ({ getLiveRows: m.rows, getRoute: m.route }));

import { GET as photo } from "./photo/[eventId]/route";
import { GET as live } from "./live/route";

const as = (role: string, companyAttendance = false) => m.user.mockResolvedValue({ id: "u", role, companyAttendance });
const openPhoto = async () => (await photo(new Request("https://x.test/p"), { params: Promise.resolve({ eventId: "e1" }) })).status;
const openLive = async (query: string) => {
  const nextUrl = new URL(`https://x.test/api/attendance/live${query}`);
  return (await live({ nextUrl } as unknown as NextRequest)).status;
};

beforeEach(() => {
  vi.resetAllMocks();
  m.photo.mockResolvedValue({ bytes: Buffer.from("x") });
  m.rows.mockResolvedValue([]);
  m.route.mockResolvedValue([]);
});

describe("selfies", () => {
  const event = (group: string) => m.event.mockResolvedValue({ photoKey: "k", thumbKey: null, day: { group } });
  it("Management: company yes, supervisor no; Admin: both", async () => {
    as("MANAGEMENT");
    event("COMPANY");
    expect(await openPhoto()).toBe(200);
    event("SITE");
    expect(await openPhoto()).toBe(403);
    as("ADMIN");
    expect(await openPhoto()).toBe(200);
  });
  it("employees, supervisors and HR open nobody's", async () => {
    event("COMPANY");
    for (const role of ["SALES", "HR", "SITE_SUPERVISOR"]) {
      as(role, true);
      expect(await openPhoto(), role).toBe(403);
    }
    expect(m.photo).not.toHaveBeenCalled();
  });
});

describe("live map", () => {
  it("Management gets the company list only", async () => {
    as("MANAGEMENT");
    expect(await openLive("?group=COMPANY")).toBe(200);
    expect(m.rows).toHaveBeenCalledWith({ includeTest: false, group: "COMPANY" });
    expect(await openLive("")).toBe(403);
  });
  it("a supervisor's day is refused even when the address says company", async () => {
    as("MANAGEMENT");
    m.day.mockResolvedValue(null); // no such day on the company side
    expect(await openLive("?group=COMPANY&dayId=d1")).toBe(403);
    expect(m.day.mock.calls[0][0].where).toEqual({ id: "d1", group: "COMPANY" });
    expect(m.route).not.toHaveBeenCalled();
    m.day.mockResolvedValue({ id: "d1" });
    expect(await openLive("?group=COMPANY&dayId=d1")).toBe(200);
  });
  it("employees see nobody, not even with the company address", async () => {
    as("SALES", true);
    expect(await openLive("?group=COMPANY")).toBe(403);
  });
});
