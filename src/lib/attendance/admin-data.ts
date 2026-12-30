import "server-only";

import type { AttDay, AttEvent } from "@prisma/client";
import { db } from "@/lib/db";
import { dayFlags, dayStrip, monthCell, monthDateKeys, monthTip, monthTotals, type MonthCode } from "./admin-rules";
import { dbDateOf, EVENT_FLAGS, isSunday, istClock, istDateKey, windowStatuses, type WindowStatus } from "./rules";
import { clock12, formatHours } from "./format";
import { locate, type Place } from "./places";
import { loadPlaces } from "./places-data";
import { ago, trackerNote, type TrackingStatus } from "./tracking";
import { windowsOf } from "./settings-shape";
import { getAttendanceSettings } from "./settings";

/** Read side of the Admin pages. Windows and "missed" are computed here on read, from the current settings. */

/** Test supervisors (and an Admin's own test marks) are left out unless a page asks for them, so reports can never show them by mistake. */
export type TestOpt = { includeTest?: boolean };
const REAL_SUPERVISOR = { role: "SITE_SUPERVISOR", isTestSupervisor: false } as const;
const onlyReal = (o: TestOpt) => (o.includeTest ? {} : { user: REAL_SUPERVISOR });
const shownName = (u: { name: string; isTestSupervisor: boolean }) => (u.isTestSupervisor ? `${u.name} (test)` : u.name);

export type DayRow = {
  id: string;
  userId: string;
  userName: string;
  mobile: string;
  siteId: string;
  siteName: string;
  dateKey: string;
  status: AttDay["status"];
  dayType: AttDay["dayType"];
  hoursWorked: number | null;
  /** "4:15 PM" / "" and "2h 39 mins" / "": from the day itself, so manual entries (no events) have them too. */
  inClock: string;
  outClock: string;
  workedText: string;
  late: boolean;
  reviewStatus: AttDay["reviewStatus"];
  reviewReason: string | null;
  flags: string[];
  strip: ReturnType<typeof dayStrip>;
  events: { id: string; type: AttEvent["type"]; time: string; hasPhoto: boolean; distanceM: number | null }[];
  /** Live tracking of a still-open day (null when tracking is off or the day is closed). */
  tracking: { status: TrackingStatus; placeName: string | null; distanceM: number | null; lastSeenClock: string | null; ago: string; phoneNote: string | null } | null;
};

type DayWithRefs = AttDay & { user: { name: string; username: string | null; isTestSupervisor: boolean }; site: { name: string }; events: AttEvent[] };

type TrackCtx = { enabled: boolean; gapMinutes: number; ownBySite: Map<string, Place>; places: Place[] };

function toRow(day: DayWithRefs, windowsJson: unknown, now: Date, track: TrackCtx): DayRow {
  const dateKey = day.date.toISOString().slice(0, 10);
  const presenceIdx = day.events.flatMap((e) => (e.type === "PRESENCE" && e.windowIndex !== null ? [e.windowIndex] : []));
  const statuses: WindowStatus[] = windowStatuses({ dateKey, now, windows: windowsOf(windowsJson), checkInAt: day.checkInAt, checkOutAt: day.checkOutAt, presenceIdx });
  const where =
    track.enabled && day.status === "OPEN" && !day.checkOutAt && day.checkInAt && day.trackingTokenHash
      ? locate({
          last: day.lastLat != null && day.lastLng != null ? { lat: day.lastLat, lng: day.lastLng } : null,
          own: track.ownBySite.get(day.siteId) ?? null,
          places: track.places, distanceM: day.lastDistanceM, accuracyM: day.lastAccuracyM, lastPingAt: day.lastPingAt, checkInAt: day.checkInAt, now, gapMinutes: track.gapMinutes,
        })
      : null;
  const events = [...day.events].sort((a, b) => a.serverTime.getTime() - b.serverTime.getTime());
  return {
    id: day.id,
    userId: day.userId,
    userName: shownName(day.user),
    mobile: day.user.username ?? "",
    siteId: day.siteId,
    siteName: day.site.name,
    dateKey,
    status: day.status,
    dayType: day.dayType,
    hoursWorked: day.hoursWorked,
    inClock: day.checkInAt ? clock12(day.checkInAt) : "",
    outClock: day.checkOutAt ? clock12(day.checkOutAt) : "",
    workedText: day.hoursWorked === null ? "" : formatHours(day.hoursWorked),
    late: day.late,
    reviewStatus: day.reviewStatus,
    reviewReason: day.reviewReason,
    flags: [...dayFlags({ status: day.status, events, statuses }), ...(day.gapAlertedAt ? [EVENT_FLAGS.TRACKING_GAP] : []), ...(day.fakeGpsSeen ? [EVENT_FLAGS.FAKE_GPS] : [])],
    strip: dayStrip({ checkInAt: day.checkInAt, checkOutAt: day.checkOutAt, statuses }),
    events: events.map((e) => ({
      id: e.id,
      type: e.type,
      time: new Date(e.serverTime.getTime() + 330 * 60_000).toISOString().slice(11, 16),
      hasPhoto: !!e.photoKey,
      distanceM: e.distanceFromSiteM,
    })),
    tracking:
      where
        ? {
            status: where.status,
            placeName: where.place?.name ?? null,
            distanceM: day.lastDistanceM,
            lastSeenClock: day.lastPingAt ? istClock(day.lastPingAt) : null,
            ago: ago(day.lastPingAt, now),
            phoneNote: trackerNote({ diagAt: day.trackerDiagAt, fixAt: day.trackerFixAt, diag: day.trackerDiag, appVersion: day.trackerAppVersion, now }),
          }
        : null,
  };
}

async function trackCtx(settings: { liveTrackingEnabled: boolean; signalGapFlagMinutes: number }, days: { siteId: string }[]): Promise<TrackCtx> {
  const siteIds = [...new Set(days.map((d) => d.siteId))];
  const geos = settings.liveTrackingEnabled && siteIds.length ? await db.attSiteGeo.findMany({ where: { siteId: { in: siteIds } }, select: { siteId: true, lat: true, lng: true, radiusM: true, site: { select: { name: true } } } }) : [];
  const places = settings.liveTrackingEnabled && siteIds.length ? await loadPlaces() : [];
  return { enabled: settings.liveTrackingEnabled, gapMinutes: settings.signalGapFlagMinutes, ownBySite: new Map(geos.map((g) => [g.siteId, { key: g.siteId, name: g.site.name, lat: g.lat, lng: g.lng, radiusM: g.radiusM }])), places };
}

const include = { user: { select: { name: true, username: true, isTestSupervisor: true } }, site: { select: { name: true } }, events: true } as const;

export async function getDaysFor(dateKey: string, siteId?: string, opts: TestOpt = {}): Promise<{ rows: DayRow[]; notYet: { id: string; name: string; sites: string[] }[] }> {
  const settings = await getAttendanceSettings();
  const now = new Date();
  const days = await db.attDay.findMany({ where: { date: dbDateOf(dateKey), ...(siteId ? { siteId } : {}), ...onlyReal(opts) }, include, orderBy: { checkInAt: "asc" } });
  const track = await trackCtx(settings, days);
  const present = new Set(days.map((d) => d.userId));
  const supervisors = await db.user.findMany({
    where: { ...(opts.includeTest ? { role: "SITE_SUPERVISOR" as const } : REAL_SUPERVISOR), isActive: true, createdAt: { lt: new Date(dbDateOf(dateKey).getTime() + 24 * 3_600_000 - 330 * 60_000) }, ...(siteId ? { attSites: { some: { siteId } } } : { attSites: { some: {} } }) },
    select: { id: true, name: true, isTestSupervisor: true, attSites: { select: { site: { select: { name: true } } } } },
    orderBy: { name: "asc" },
  });
  return {
    rows: days.map((d) => toRow(d, settings.presenceWindows, now, track)),
    notYet: supervisors.filter((s) => !present.has(s.id)).map((s) => ({ id: s.id, name: shownName(s), sites: s.attSites.map((x) => x.site.name) })),
  };
}

/** Every day record from `fromKey` to `toKey` (inclusive), oldest first, in one query: for the Google Sheet and the Accounts report. */
export async function getDaysBetween(fromKey: string, toKey: string): Promise<DayRow[]> {
  const settings = await getAttendanceSettings();
  const days = await db.attDay.findMany({ where: { date: { gte: dbDateOf(fromKey), lte: dbDateOf(toKey) }, ...onlyReal({}) }, include, orderBy: [{ date: "asc" }, { checkInAt: "asc" }] });
  const track = await trackCtx(settings, days);
  const now = new Date();
  return days.map((d) => toRow(d, settings.presenceWindows, now, track));
}

export async function countPendingReview(): Promise<number> {
  return db.attDay.count({ where: { reviewStatus: "PENDING", ...onlyReal({}) } });
}

export async function getReviewQueue(limit = 100, opts: TestOpt = {}): Promise<DayRow[]> {
  const settings = await getAttendanceSettings();
  const days = await db.attDay.findMany({ where: { reviewStatus: "PENDING", ...onlyReal(opts) }, include, orderBy: { date: "desc" }, take: limit });
  const now = new Date();
  const track = await trackCtx(settings, days);
  return days.map((d) => toRow(d, settings.presenceWindows, now, track));
}

export type MonthGrid = {
  month: string;
  dateKeys: string[];
  /** `tips[i]` = hover text of day i ("" = nothing to say), see monthTip. */
  rows: { userId: string; name: string; sites: string; codes: MonthCode[]; tips: string[]; totals: ReturnType<typeof monthTotals> }[];
};

export async function getMonthGrid(month: string, todayKey: string, siteId?: string, opts: TestOpt = {}): Promise<MonthGrid> {
  const dateKeys = monthDateKeys(month);
  const from = dbDateOf(dateKeys[0]);
  const to = dbDateOf(dateKeys[dateKeys.length - 1]);
  const [days, holidays, supervisors] = await Promise.all([
    db.attDay.findMany({ where: { date: { gte: from, lte: to }, ...(siteId ? { siteId } : {}) }, select: { userId: true, date: true, status: true, dayType: true, late: true, reviewStatus: true, checkInAt: true, checkOutAt: true, hoursWorked: true } }),
    db.attHoliday.findMany({ where: { date: { gte: from, lte: to } }, select: { date: true } }),
    db.user.findMany({
      where: { ...(opts.includeTest ? { role: "SITE_SUPERVISOR" as const } : REAL_SUPERVISOR), ...(siteId ? { attSites: { some: { siteId } } } : {}), OR: [{ isActive: true }, { attDays: { some: { date: { gte: from, lte: to } } } }] },
      select: { id: true, name: true, isTestSupervisor: true, createdAt: true, attSites: { select: { site: { select: { name: true } } } } },
      orderBy: { name: "asc" },
    }),
  ]);
  const off = new Set(holidays.map((h) => h.date.toISOString().slice(0, 10)));
  const byUser = new Map<string, Map<string, (typeof days)[number]>>();
  for (const d of days) {
    const m = byUser.get(d.userId) ?? new Map();
    m.set(d.date.toISOString().slice(0, 10), d);
    byUser.set(d.userId, m);
  }
  return {
    month,
    dateKeys,
    rows: supervisors.map((s) => {
      const mine = byUser.get(s.id);
      const codes = dateKeys.map((k) => monthCell({ day: mine?.get(k) ?? null, dateKey: k, todayKey, off: isSunday(k) || off.has(k), joinedKey: istDateKey(s.createdAt) }));
      const tips = dateKeys.map((k) => monthTip(mine?.get(k) ?? null));
      return { userId: s.id, name: shownName(s), sites: s.attSites.map((x) => x.site.name).join(", "), codes, tips, totals: monthTotals(codes) };
    }),
  };
}

export type WorkersReport = {
  month: string;
  siteName: string;
  daily: { dateKey: string; present: number; half: number; absent: number }[];
  perWorker: { id: string; name: string; trade: string; contractor: string; present: number; half: number; absent: number; days: number }[];
  byTrade: { trade: string; days: number }[];
  byContractor: { contractor: string; days: number }[];
};

export async function getWorkersReport(month: string, siteId: string): Promise<WorkersReport | null> {
  const site = await db.site.findUnique({ where: { id: siteId }, select: { name: true } });
  if (!site) return null;
  const dateKeys = monthDateKeys(month);
  const from = dbDateOf(dateKeys[0]);
  const to = dbDateOf(dateKeys[dateKeys.length - 1]);
  const workers = await db.attWorker.findMany({
    where: { siteId },
    select: { id: true, name: true, trade: true, contractor: true, active: true, marks: { where: { date: { gte: from, lte: to } }, select: { date: true, status: true } } },
    orderBy: { name: "asc" },
  });
  const daily = new Map(dateKeys.map((k) => [k, { dateKey: k, present: 0, half: 0, absent: 0 }]));
  const perWorker: WorkersReport["perWorker"] = [];
  for (const w of workers) {
    let present = 0, half = 0, absent = 0;
    for (const m of w.marks) {
      const row = daily.get(m.date.toISOString().slice(0, 10));
      if (m.status === "PRESENT") { present++; if (row) row.present++; }
      else if (m.status === "HALF") { half++; if (row) row.half++; }
      else { absent++; if (row) row.absent++; }
    }
    if (!w.active && present + half + absent === 0) continue; // removed worker with nothing this month
    perWorker.push({ id: w.id, name: w.name, trade: w.trade, contractor: w.contractor ?? "", present, half, absent, days: present + half / 2 });
  }
  const sum = (key: "trade" | "contractor") => {
    const m = new Map<string, number>();
    for (const w of perWorker) m.set(w[key] || "(none)", (m.get(w[key] || "(none)") ?? 0) + w.days);
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  };
  return {
    month,
    siteName: site.name,
    daily: [...daily.values()],
    perWorker,
    byTrade: sum("trade").map(([trade, days]) => ({ trade, days })),
    byContractor: sum("contractor").map(([contractor, days]) => ({ contractor, days })),
  };
}
