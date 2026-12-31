import { beforeEach, describe, expect, it, vi } from "vitest";
import { Prisma, type AttDay } from "@prisma/client";

const m = vi.hoisted(() => ({ pings: vi.fn(), events: vi.fn(), geos: vi.fn(), days: vi.fn(), update: vi.fn(), purge: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("./settings", () => ({ getAttendanceSettings: async () => ({ liveTrackingEnabled: true, signalGapFlagMinutes: 20 }) }));
vi.mock("@/lib/db", () => ({
  db: {
    $queryRaw: m.pings,
    attLocationPing: { deleteMany: m.purge },
    attEvent: { findMany: m.events },
    attSiteGeo: { findMany: m.geos },
    attPlace: { findMany: async () => [] },
    attDay: { findMany: m.days, updateMany: m.update },
    attSetting: { upsert: async () => ({ breadcrumbRetentionDays: 30 }) },
  },
}));

import { getBreakups, saveBreakups } from "./breakup-data";
import { purgeOldPings } from "./retention";

const settings = { liveTrackingEnabled: true, signalGapFlagMinutes: 20 };
const now = new Date("2026-12-31T00:00:00Z");
const day = (over: Partial<AttDay> = {}) =>
  ({ id: "d1", siteId: "a", officeId: null, status: "COMPLETE", checkInAt: new Date("2026-12-30T04:00:00Z"), checkOutAt: new Date("2026-12-30T05:00:00Z"), hoursWorked: 1, locationBreakup: null, ...over }) as AttDay;
const saved = { own: { name: "Site A", min: 60 }, others: [], away: 0, noSignal: 0 };
const allSilent = { own: { name: "Site A", min: 0 }, others: [], away: 0, noSignal: 60 };

beforeEach(() => {
  vi.clearAllMocks();
  m.pings.mockResolvedValue([]);
  m.events.mockResolvedValue([]);
  m.geos.mockResolvedValue([{ siteId: "a", lat: 26, lng: 80, radiusM: 200, site: { name: "Site A" } }]);
  m.days.mockResolvedValue([]);
  m.update.mockResolvedValue({ count: 1 });
  m.purge.mockResolvedValue({ count: 0 });
});

describe("getBreakups", () => {
  it("a list of saved days runs no query at all", async () => {
    expect((await getBreakups([day({ locationBreakup: saved })], settings, now)).get("d1")).toEqual(saved);
    for (const q of [m.pings, m.events, m.geos]) expect(q).not.toHaveBeenCalled();
  });
  it("reads points only for the days that are not saved yet", async () => {
    const r = await getBreakups([day({ locationBreakup: saved }), day({ id: "d2" })], settings, now);
    expect(m.pings.mock.calls[0][1].values).toEqual(["d2"]);
    expect(r.get("d2")).toEqual(allSilent);
  });
  it("reads packed points", async () => {
    const ms = (min: number) => day().checkInAt!.getTime() + min * 60_000;
    m.pings.mockResolvedValue([{ dayId: "d1", packed: Array.from({ length: 12 }, (_, i) => `${i < 8 ? "26.00000" : "26.05000"},80.00000,20.0,${ms(i * 5)}`).join(";") }]);
    expect((await getBreakups([day()], settings, now)).get("d1")).toEqual({ own: { name: "Site A", min: 40 }, others: [], away: 20, noSignal: 0 });
  });
  it("says nothing for a day that was not tracked, or a site without a location", async () => {
    expect((await getBreakups([day({ status: "MANUAL" })], settings, now)).get("d1")).toBeNull();
    expect((await getBreakups([day()], { ...settings, liveTrackingEnabled: false }, now)).get("d1")).toBeNull();
    m.geos.mockResolvedValue([]);
    expect((await getBreakups([day()], settings, now)).get("d1")).toBeNull();
  });
});

describe("nightly job", () => {
  it("saves every finished day, `false` when nothing is known, and only if its times did not change meanwhile", async () => {
    m.days.mockResolvedValueOnce([day(), day({ id: "d2", status: "MANUAL" })]);
    expect(await saveBreakups(now)).toEqual({ saved: 2 });
    expect(m.update.mock.calls.map(([a]) => a.data.locationBreakup)).toEqual([allSilent, false]);
    expect(m.update.mock.calls[0][0].where).toEqual({ id: "d1", checkInAt: day().checkInAt, checkOutAt: day().checkOutAt });
  });
  it("never deletes the points of a day whose breakup is not saved", async () => {
    await purgeOldPings(now);
    for (const [arg] of m.purge.mock.calls) expect(arg.where.day.locationBreakup).toEqual({ not: Prisma.DbNull });
  });
});
