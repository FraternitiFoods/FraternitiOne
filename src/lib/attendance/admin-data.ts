import "server-only";

import type { AttDay, AttEvent } from "@prisma/client";
import { db } from "@/lib/db";
import { dayFlags, dayStrip, monthCell, monthDateKeys, monthTip, monthTotals } from "./admin-rules";
import { dbDateOf, EVENT_FLAGS, isSunday, istClock, istDateKey, windowStatuses, type WindowStatus } from "./rules";
import { breakupParts, type Breakup } from "./breakup";
import { breakupSelect, getBreakups } from "./breakup-data";
import { clock12, formatHours } from "./format";
import { dayWhere, memberWhere, placeIdOf, placeKeyOf, placeNameOf, SETTINGS_ID, type AttGroup } from "./groups";
import { applyLeave, leaveByDay, leaveText, type GridCode, type LeaveTotals } from "./leave";
import { locate, type Place } from "./places";
import { loadPlaces } from "./places-data";
import { ago, trackerNote, type TrackingStatus } from "./tracking";
import { windowsOf } from "./settings-shape";
import { getAttendanceSettings } from "./settings";

/** Read side of the Admin pages. Windows and "missed" are computed here on read, from the current settings. */

/**
 * Test people (and an Admin's own test marks) are left out unless a page asks for them, so reports can never show them by mistake.
 * `group` picks supervisors (default) or company employees; the two are never returned together.
 */
export type ListOpt = { includeTest?: boolean; group?: AttGroup };
const daysOf = (o: ListOpt) => dayWhere(o.group ?? "SITE", o.includeTest);
const atPlace = (group: AttGroup, placeId: string | undefined) => (!placeId ? {} : group === "COMPANY" ? { officeId: placeId } : { siteId: placeId });
/** People of a group, optionally only those assigned to one site / office. */
const peopleAt = (group: AttGroup, placeId: string | undefined) =>
  !placeId ? {} : group === "COMPANY" ? { attOffices: { some: { officeId: placeId } } } : { attSites: { some: { siteId: placeId } } };
const personSelect = {
  id: true, name: true, isTestSupervisor: true, createdAt: true, companyAttendanceSince: true, companyAttendanceEnded: true,
  attSites: { select: { site: { select: { name: true } } } },
  attOffices: { select: { office: { select: { name: true } } } },
} as const;
const placeNames = (group: AttGroup, p: { attSites: { site: { name: string } }[]; attOffices: { office: { name: string } }[] }) =>
  group === "COMPANY" ? p.attOffices.map((x) => x.office.name) : p.attSites.map((x) => x.site.name);
/** The instant an IST date ends. */
const endOfDay = (dateKey: string) => new Date(dbDateOf(dateKey).getTime() + 24 * 3_600_000 - 330 * 60_000);
const shownName = (u: { name: string; isTestSupervisor: boolean }) => (u.isTestSupervisor ? `${u.name} (test)` : u.name);

export type DayRow = {
  id: string;
  userId: string;
  userName: string;
  mobile: string;
  /** Site id and name; for a company day the office. */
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
  /** Where the hours were spent (null = not known). */
  breakup: Breakup | null;
  late: boolean;
  reviewStatus: AttDay["reviewStatus"];
  reviewReason: string | null;
  flags: string[];
  strip: ReturnType<typeof dayStrip>;
  events: { id: string; type: AttEvent["type"]; time: string; hasPhoto: boolean; distanceM: number | null }[];
  /** Live tracking of a still-open day (null when tracking is off or the day is closed). */
  tracking: { status: TrackingStatus; placeName: string | null; distanceM: number | null; lastSeenClock: string | null; ago: string; phoneNote: string | null } | null;
};

type DayWithRefs = AttDay & { user: { name: string; username: string | null; isTestSupervisor: boolean }; site: { name: string } | null; office: { name: string } | null; events: AttEvent[] };

type TrackCtx = { enabled: boolean; gapMinutes: number; ownBySite: Map<string, Place>; places: Place[] };

function toRow(day: DayWithRefs, windowsJson: unknown, now: Date, track: TrackCtx, breakup: Breakup | null): DayRow {
  const dateKey = day.date.toISOString().slice(0, 10);
  const presenceIdx = day.events.flatMap((e) => (e.type === "PRESENCE" && e.windowIndex !== null ? [e.windowIndex] : []));
  const statuses: WindowStatus[] = windowStatuses({ dateKey, now, windows: windowsOf(windowsJson), checkInAt: day.checkInAt, checkOutAt: day.checkOutAt, presenceIdx });
  const where =
    track.enabled && day.status === "OPEN" && !day.checkOutAt && day.checkInAt && day.trackingTokenHash
      ? locate({
          last: day.lastLat != null && day.lastLng != null ? { lat: day.lastLat, lng: day.lastLng } : null,
          own: track.ownBySite.get(placeIdOf(day)) ?? null,
          places: track.places, distanceM: day.lastDistanceM, accuracyM: day.lastAccuracyM, lastPingAt: day.lastPingAt, checkInAt: day.checkInAt, now, gapMinutes: track.gapMinutes,
        })
      : null;
  const events = [...day.events].sort((a, b) => a.serverTime.getTime() - b.serverTime.getTime());
  return {
    id: day.id,
    userId: day.userId,
    userName: shownName(day.user),
    mobile: day.user.username ?? "",
    siteId: placeIdOf(day),
    siteName: placeNameOf(day),
    dateKey,
    status: day.status,
    dayType: day.dayType,
    hoursWorked: day.hoursWorked,
    inClock: day.checkInAt ? clock12(day.checkInAt) : "",
    outClock: day.checkOutAt ? clock12(day.checkOutAt) : "",
    workedText: day.hoursWorked === null ? "" : formatHours(day.hoursWorked),
    breakup,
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

async function trackCtx(settings: { liveTrackingEnabled: boolean; signalGapFlagMinutes: number }, days: { siteId: string | null; officeId: string | null; status: AttDay["status"]; checkOutAt: Date | null }[]): Promise<TrackCtx> {
  const siteIds = [...new Set(days.flatMap((d) => d.siteId ?? []))];
  const officeIds = [...new Set(days.flatMap((d) => d.officeId ?? []))];
  // Positions are only shown for days that are still open, so a list of finished days needs no map data at all.
  const on = settings.liveTrackingEnabled && days.some((d) => d.status === "OPEN" && !d.checkOutAt);
  const [geos, offices, places] = await Promise.all([
    on && siteIds.length ? db.attSiteGeo.findMany({ where: { siteId: { in: siteIds } }, select: { siteId: true, lat: true, lng: true, radiusM: true, site: { select: { name: true } } } }) : [],
    on && officeIds.length ? db.attPlace.findMany({ where: { id: { in: officeIds } }, select: { id: true, name: true, lat: true, lng: true, radiusM: true } }) : [],
    on && days.length ? loadPlaces() : [],
  ]);
  const ownBySite = new Map<string, Place>([
    ...geos.map((g): [string, Place] => [g.siteId, { key: g.siteId, name: g.site.name, lat: g.lat, lng: g.lng, radiusM: g.radiusM }]),
    ...offices.map((o): [string, Place] => [o.id, { key: placeKeyOf({ siteId: null, officeId: o.id }), name: o.name, lat: o.lat, lng: o.lng, radiusM: o.radiusM }]),
  ]);
  return { enabled: on, gapMinutes: settings.signalGapFlagMinutes, ownBySite, places };
}

const include = { user: { select: { name: true, username: true, isTestSupervisor: true } }, site: { select: { name: true } }, office: { select: { name: true } }, events: true } as const;

/** Approved leaves that touch [from, to], as rows for `leaveByDay`. Company only: supervisors have no leave. */
const approvedLeaves = (from: Date, to: Date) =>
  db.attLeave.findMany({ where: { status: "APPROVED", fromDate: { lte: to }, toDate: { gte: from } }, select: { userId: true, type: true, half: true, fromDate: true, toDate: true } });

export type NotYet = { id: string; name: string; sites: string[] };
export type DayList = {
  rows: DayRow[];
  notYet: NotYet[];
  /** Company only: not checked in, but on approved leave (or working from home) that day. */
  onLeave: (NotYet & { leave: string })[];
};

export async function getDaysFor(dateKey: string, placeId?: string, opts: ListOpt = {}): Promise<DayList> {
  const group = opts.group ?? "SITE";
  const company = group === "COMPANY";
  const now = new Date();
  const date = dbDateOf(dateKey);
  const joined = company
    ? { companyAttendanceSince: { lt: endOfDay(dateKey) }, ...(placeId ? {} : { attOffices: { some: {} } }) }
    : { createdAt: { lt: endOfDay(dateKey) }, ...(placeId ? {} : { attSites: { some: {} } }) };
  const [settings, days, people, leaves] = await Promise.all([
    getAttendanceSettings(group),
    db.attDay.findMany({ where: { date, ...atPlace(group, placeId), ...daysOf(opts) }, include, orderBy: { checkInAt: "asc" } }),
    db.user.findMany({ where: { ...memberWhere(group, opts.includeTest), isActive: true, ...joined, ...peopleAt(group, placeId) }, select: personSelect, orderBy: { name: "asc" } }),
    company ? approvedLeaves(date, date) : [],
  ]);
  const [track, breakups] = await Promise.all([trackCtx(settings, days), getBreakups(days, settings, now)]);
  const present = new Set(days.map((d) => d.userId));
  const leaveOf = leaveByDay(leaves, dateKey, dateKey);
  const missing = people.filter((p) => !present.has(p.id)).map((p) => ({ id: p.id, name: shownName(p), sites: placeNames(group, p), leave: leaveOf.get(p.id)?.get(dateKey) }));
  return {
    rows: days.map((d) => toRow(d, settings.presenceWindows, now, track, breakups.get(d.id) ?? null)),
    // A half-day leave still means "come for the other half", so that person stays in the not-yet list.
    notYet: missing.filter((p) => !p.leave || p.leave.half).map(({ id, name, sites }) => ({ id, name, sites })),
    onLeave: missing.flatMap(({ leave, ...p }) => (leave && !leave.half ? [{ ...p, leave: leaveText(leave) }] : [])),
  };
}

/** Every day record from `fromKey` to `toKey` (inclusive), oldest first, in one query: for the Google Sheet and the Accounts report. */
export async function getDaysBetween(fromKey: string, toKey: string, group: AttGroup = "SITE"): Promise<DayRow[]> {
  const [settings, days] = await Promise.all([
    getAttendanceSettings(group),
    db.attDay.findMany({ where: { date: { gte: dbDateOf(fromKey), lte: dbDateOf(toKey) }, ...daysOf({ group }) }, include, orderBy: [{ date: "asc" }, { checkInAt: "asc" }] }),
  ]);
  const now = new Date();
  const [track, breakups] = await Promise.all([trackCtx(settings, days), getBreakups(days, settings, now)]);
  return days.map((d) => toRow(d, settings.presenceWindows, now, track, breakups.get(d.id) ?? null));
}

export async function countPendingReview(group: AttGroup = "SITE"): Promise<number> {
  return db.attDay.count({ where: { reviewStatus: "PENDING", ...daysOf({ group }) } });
}

export async function getReviewQueue(limit = 100, opts: ListOpt = {}): Promise<DayRow[]> {
  const [settings, days] = await Promise.all([
    getAttendanceSettings(opts.group),
    db.attDay.findMany({ where: { reviewStatus: "PENDING", ...daysOf(opts) }, include, orderBy: { date: "desc" }, take: limit }),
  ]);
  const now = new Date();
  const [track, breakups] = await Promise.all([trackCtx(settings, days), getBreakups(days, settings, now)]);
  return days.map((d) => toRow(d, settings.presenceWindows, now, track, breakups.get(d.id) ?? null));
}

export type MonthGrid = {
  month: string;
  dateKeys: string[];
  /** `tips[i]` = hover text of day i ("" = nothing to say), see monthTip. */
  rows: { userId: string; name: string; sites: string; codes: GridCode[]; tips: string[]; totals: ReturnType<typeof monthTotals>; /** Minutes in the order of BREAKUP_HEADERS, over the days that count (P, L, H, S). */ whereMin?: number[]; /** Company only: leave days used this month. */ leave?: LeaveTotals | null }[];
};

export async function getMonthGrid(month: string, todayKey: string, placeId?: string, opts: ListOpt = {}): Promise<MonthGrid> {
  const group = opts.group ?? "SITE";
  const company = group === "COMPANY";
  const dateKeys = monthDateKeys(month);
  const from = dbDateOf(dateKeys[0]);
  const to = dbDateOf(dateKeys[dateKeys.length - 1]);
  const inMonth = { date: { gte: from, lte: to } };
  // Someone who left (or was switched off) still appears in the months they worked.
  const people = company
    ? { role: { not: "SITE_SUPERVISOR" as const }, ...(opts.includeTest ? {} : { isTestSupervisor: false }), OR: [{ isActive: true, companyAttendance: true }, { attDays: { some: { ...inMonth, group } } }] }
    : { ...memberWhere(group, opts.includeTest), OR: [{ isActive: true }, { attDays: { some: { ...inMonth, group } } }] };
  const [settings, days, holidays, persons, leaves] = await Promise.all([
    // A plain read: the upsert of getAttendanceSettings costs several round trips, which made this page slower.
    db.attSetting.findUnique({ where: { id: SETTINGS_ID[group] }, select: { liveTrackingEnabled: true, signalGapFlagMinutes: true } }),
    db.attDay.findMany({ where: { ...inMonth, group, ...atPlace(group, placeId) }, select: { ...breakupSelect, userId: true, date: true, dayType: true, late: true, reviewStatus: true } }),
    db.attHoliday.findMany({ where: { ...inMonth, group }, select: { date: true } }),
    db.user.findMany({ where: { ...people, ...peopleAt(group, placeId) }, select: personSelect, orderBy: { name: "asc" } }),
    company ? approvedLeaves(from, to) : [],
  ]);
  const breakups = await getBreakups(days, settings ?? { liveTrackingEnabled: false, signalGapFlagMinutes: 20 }, new Date());
  const off = new Set(holidays.map((h) => h.date.toISOString().slice(0, 10)));
  const byUser = new Map<string, Map<string, (typeof days)[number]>>();
  for (const d of days) {
    const m = byUser.get(d.userId) ?? new Map();
    m.set(d.date.toISOString().slice(0, 10), d);
    byUser.set(d.userId, m);
  }
  const leaveOf = leaveByDay(leaves, dateKeys[0], dateKeys[dateKeys.length - 1]);
  return {
    month,
    dateKeys,
    rows: persons.map((s) => {
      const mine = byUser.get(s.id);
      const joinedKey = istDateKey(company ? (s.companyAttendanceSince ?? s.createdAt) : s.createdAt);
      const leftKey = company && s.companyAttendanceEnded ? istDateKey(s.companyAttendanceEnded) : undefined;
      const plain = dateKeys.map((k) => monthCell({ day: mine?.get(k) ?? null, dateKey: k, todayKey, off: isSunday(k) || off.has(k), joinedKey, leftKey }));
      const totals = monthTotals(plain);
      const dayBreakups = dateKeys.map((k) => breakups.get(mine?.get(k)?.id ?? "") ?? null);
      const whereMin = breakupParts(dayBreakups.filter((_, i) => ["P", "L", "H", "S"].includes(plain[i])));
      const person = { userId: s.id, name: shownName(s), sites: placeNames(group, s).join(", "), whereMin };
      const tips = dateKeys.map((k, i) => monthTip(mine?.get(k) ?? null, company ? "Still at work" : "Still on site", dayBreakups[i]));
      if (!company) return { ...person, codes: plain, tips, totals, leave: null };
      const myLeaves = leaveOf.get(s.id);
      const { codes, used, excusedAbsent } = applyLeave({ codes: plain, dateKeys, todayKey, off, leaves: myLeaves });
      const withLeave = tips.map((t, i) => {
        const l = myLeaves?.get(dateKeys[i]);
        return l ? [t, leaveText(l)].filter(Boolean).join("\n") : t;
      });
      return { ...person, codes, tips: withLeave, totals: { ...totals, absent: totals.absent - excusedAbsent }, leave: used };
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
