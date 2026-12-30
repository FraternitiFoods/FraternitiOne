/**
 * Throwaway DB check of recordAttendanceEvent (Attendance P2-P3) on the PREVIEW DB. Creates a fixture site + 3 supervisors
 * (usernames 9000000001-3, site sourceKey TMP-ATT-SITE), runs the rules with injected server times, and removes everything
 * (events, days, users, sites, geo, audit rows; the default AttSetting row is left, the app creates it on first use anyway) in `finally`.
 * Run: npx tsx --conditions=react-server scripts/tmp-e2e-attendance.ts
 */
import "dotenv/config";
import { db } from "@/lib/db";
import { recordAttendanceEvent, type RecordInput } from "@/lib/attendance/record-event";
import { closeForgottenDays } from "@/lib/attendance/close-days";
import { approveDay, manualEntry, rejectDay, resetPhone } from "@/lib/attendance/admin-store";
import { getMonthGrid, getReviewQueue, getWorkersReport } from "@/lib/attendance/admin-data";
import { PRESENCE_CHECKS_ENABLED } from "@/lib/attendance/settings-shape";
import { purgeOldPhotos } from "@/lib/attendance/retention";
import { addHoliday, removeHoliday } from "@/lib/attendance/admin-store";
import { addWorker, markAllPresent, markWorker, setWorkerActive, updateWorker } from "@/lib/attendance/worker-store";

const USERNAMES = ["9000000001", "9000000002", "9000000003", "9000000009"];
const SITE_KEY = "TMP-ATT-SITE";
const GEO = { lat: 26.8467, lng: 80.9462 };
let failures = 0;
/** Presence checks can be switched off in the code (settings-shape.ts); their expectations only count while they are on. */
const presenceCheck: typeof check = (name, ok, extra) => (PRESENCE_CHECKS_ENABLED ? check(name, ok, extra) : console.log(`SKIP  ${name} (presence checks are off)`));
const check = (name: string, ok: boolean, extra?: unknown) => {
  if (!ok) failures++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : "  -> " + JSON.stringify(extra)}`);
};

async function cleanup() {
  const users = await db.user.findMany({ where: { username: { in: USERNAMES } }, select: { id: true } });
  const ids = users.map((u) => u.id);
  await db.auditEvent.deleteMany({ where: { OR: [{ entityId: { in: ids } }, { actorId: { in: ids } }] } });
  await db.attDay.deleteMany({ where: { userId: { in: ids } } }); // events cascade
  await db.attWorker.deleteMany({ where: { site: { sourceKey: { startsWith: SITE_KEY } } } }); // marks cascade (site delete is RESTRICTed by workers)
  await db.user.deleteMany({ where: { id: { in: ids } } }); // sessions / AttSupervisorSite cascade
  await db.site.deleteMany({ where: { sourceKey: { startsWith: SITE_KEY } } }); // AttSiteGeo cascades
}

async function main() {
  await cleanup();
  const site = await db.site.create({ data: { sourceKey: SITE_KEY, name: "TMP ATT SITE", attGeo: { create: { ...GEO, radiusM: 200, setByName: "tmp" } } } });
  const other = await db.site.create({ data: { sourceKey: SITE_KEY + "-2", name: "TMP ATT SITE 2" } });
  const [a, b, c, adm] = await Promise.all(
    USERNAMES.map((u, i) => db.user.create({ data: { createdAt: new Date("2026-12-01T00:00:00Z"), name: `TMP ATT ${i}`, email: `${u}@supervisor.invalid`, username: u, role: i === 3 ? "ADMIN" : "SITE_SUPERVISOR", attSites: i < 2 ? { create: { siteId: site.id } } : undefined } })),
  );
  await db.attSupervisorSite.create({ data: { userId: a.id, siteId: other.id } });

  let n = 0;
  const base = (over: Partial<RecordInput>): RecordInput => ({
    userId: a.id, siteId: site.id, type: "CHECK_IN", idempotencyKey: `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`,
    point: GEO, accuracyM: 15, photoKey: null, photoNotLive: false, deviceId: "device-aaaaaaaaaaaaaaaa", userAgent: "tmp", ip: null, ...over,
  });
  const t = (s: string) => new Date(s); // 04:00Z = 09:30 IST

  // Day 1: normal check in / out
  const ci = base({ now: t("2026-12-10T04:20:00Z") }); // 09:50 IST -> late
  let r = await recordAttendanceEvent(ci);
  check("check in inside site ok, no flags", r.ok && !r.duplicate && r.flags.length === 0, r);
  r = await recordAttendanceEvent(ci);
  check("same idempotency key -> duplicate, no second event", r.ok && r.duplicate && (await db.attEvent.count({ where: { idempotencyKey: ci.idempotencyKey } })) === 1, r);
  r = await recordAttendanceEvent(base({ now: t("2026-12-10T05:00:00Z") }));
  check("second check in same day refused", !r.ok && r.code === "ALREADY_CHECKED_IN", r);
  r = await recordAttendanceEvent(base({ now: t("2026-12-10T05:00:00Z"), deviceId: "device-bbbbbbbbbbbbbbbb" }));
  check("other phone blocked", !r.ok && r.code === "DIFFERENT_PHONE", r);
  r = await recordAttendanceEvent(base({ type: "CHECK_OUT", now: t("2026-12-10T05:00:00Z"), point: null }));
  check("no location refused (setting off)", !r.ok && r.code === "NO_LOCATION", r);
  r = await recordAttendanceEvent(base({ type: "CHECK_OUT", now: t("2026-12-10T12:30:00Z"), point: { lat: 26.86, lng: 80.9462 } }));
  check("check out outside site: ok + Outside site flag", r.ok && r.flags.includes("Outside site"), r);
  const day1 = await db.attDay.findUnique({ where: { userId_date: { userId: a.id, date: new Date("2026-12-10T00:00:00Z") } } });
  check("day: COMPLETE, FULL, late, PENDING review", day1?.status === "COMPLETE" && day1.dayType === "FULL" && day1.late && day1.reviewStatus === "PENDING", day1);
  r = await recordAttendanceEvent(base({ type: "CHECK_OUT", now: t("2026-12-10T12:40:00Z") }));
  check("second check out refused", !r.ok && r.code === "ALREADY_CHECKED_OUT", r);

  // Day 2: check out without check in; assignment; another user on the same phone; checkout at another site
  r = await recordAttendanceEvent(base({ type: "CHECK_OUT", now: t("2026-12-11T04:00:00Z") }));
  check("check out before check in refused", !r.ok && r.code === "NOT_CHECKED_IN", r);
  r = await recordAttendanceEvent(base({ userId: c.id, now: t("2026-12-11T04:00:00Z"), deviceId: "device-cccccccccccccccc" }));
  check("unassigned site refused", !r.ok && r.code === "NOT_ASSIGNED", r);
  r = await recordAttendanceEvent(base({ userId: b.id, now: t("2026-12-11T04:00:00Z"), deviceId: "device-aaaaaaaaaaaaaaaa" }));
  check("same phone as another user: flagged, not blocked", r.ok && r.flags.includes("Phone of another user"), r);
  r = await recordAttendanceEvent(base({ now: t("2026-12-11T04:05:00Z") }));
  await recordAttendanceEvent(base({ siteId: other.id, type: "CHECK_OUT", now: t("2026-12-11T12:30:00Z") }));
  const day2 = await db.attDay.findUnique({ where: { userId_date: { userId: a.id, date: new Date("2026-12-11T00:00:00Z") } }, include: { events: true } });
  check("checkout at other site flagged + site has no GPS flag", day2?.events.some((e) => e.flags.includes("Checkout at other site") && e.flags.includes("Site location not set")) === true, day2?.events.map((e) => e.flags));

  // Day 3: teleport, then late checkout next day, holiday (Sunday 2026-12-13)
  await recordAttendanceEvent(base({ now: t("2026-12-13T04:00:00Z") }));
  r = await recordAttendanceEvent(base({ type: "CHECK_OUT", now: t("2026-12-13T04:10:00Z"), point: { lat: 27.75, lng: 80.9462 } }));
  check("teleport flagged", r.ok && r.flags.includes("Teleport"), r);
  const sun = await db.attDay.findUnique({ where: { userId_date: { userId: a.id, date: new Date("2026-12-13T00:00:00Z") } } });
  check("Sunday = holiday work", sun?.holidayWork === true, sun);
  await recordAttendanceEvent(base({ now: t("2026-12-14T04:00:00Z") }));
  r = await recordAttendanceEvent(base({ type: "CHECK_OUT", now: t("2026-12-15T04:00:00Z") })); // next IST day, no check in that day
  check("check out after midnight closes the open day, flagged Late checkout", r.ok && r.flags.includes("Late checkout"), r);

  await db.user.update({ where: { id: b.id }, data: { deviceId: null, deviceBoundAt: null } }); // b shared a's phone above; unbind so later days are clean
  // P3: presence checks, missed windows, end-of-day close (default windows 12:00-13:30 and 15:30-17:00 IST)
  await recordAttendanceEvent(base({ now: t("2026-12-16T04:10:00Z") })); // 09:40 IST
  r = await recordAttendanceEvent(base({ type: "PRESENCE", now: t("2026-12-16T05:30:00Z") })); // 11:00
  check("presence outside a window refused", !r.ok && r.code === "NO_WINDOW", r);
  r = await recordAttendanceEvent(base({ type: "PRESENCE", now: t("2026-12-16T07:00:00Z"), siteId: other.id })); // 12:30, phone says other site
  const pe = r.ok ? await db.attEvent.findUnique({ where: { id: r.eventId } }) : null;
  presenceCheck("presence in window ok, windowIndex 0, always the day's site", r.ok && pe?.windowIndex === 0 && pe.siteId === site.id, pe);
  r = await recordAttendanceEvent(base({ type: "PRESENCE", now: t("2026-12-16T07:10:00Z") }));
  presenceCheck("second presence in the same window refused", !r.ok && r.code === "PRESENCE_DONE", r);
  r = await recordAttendanceEvent(base({ type: "CHECK_OUT", now: t("2026-12-16T12:00:00Z") })); // 17:30 IST, 2nd window missed
  const d16 = await db.attDay.findUnique({ where: { userId_date: { userId: a.id, date: new Date("2026-12-16T00:00:00Z") } } });
  presenceCheck("checkout with a missed window: flag + PENDING", r.ok && r.flags.includes("Missed presence check") && d16?.reviewStatus === "PENDING", { r, d16 });

  await recordAttendanceEvent(base({ now: t("2026-12-17T04:10:00Z") }));
  await recordAttendanceEvent(base({ type: "PRESENCE", now: t("2026-12-17T07:00:00Z") }));
  r = await recordAttendanceEvent(base({ type: "PRESENCE", now: t("2026-12-17T10:30:00Z") })); // 16:00 IST
  const pe2 = r.ok ? await db.attEvent.findUnique({ where: { id: r.eventId } }) : null;
  presenceCheck("second window gets windowIndex 1", r.ok && pe2?.windowIndex === 1, pe2);
  r = await recordAttendanceEvent(base({ type: "CHECK_OUT", now: t("2026-12-17T12:30:00Z") })); // 18:00
  const d17 = await db.attDay.findUnique({ where: { userId_date: { userId: a.id, date: new Date("2026-12-17T00:00:00Z") } } });
  check("clean day with both presence checks: no flags, review OK", r.ok && r.flags.length === 0 && d17?.reviewStatus === "OK", { r, d17 });
  r = await recordAttendanceEvent(base({ userId: b.id, type: "PRESENCE", now: t("2026-12-16T07:00:00Z") }));
  check("presence without check in refused", !r.ok && r.code === "NOT_CHECKED_IN", r);

  await recordAttendanceEvent(base({ now: t("2026-12-18T04:10:00Z") })); // never checked out
  const closedNow = await closeForgottenDays(t("2026-12-18T20:30:00Z"), { userIds: [a.id] }); // 02:00 IST next day
  const d18 = await db.attDay.findUnique({ where: { userId_date: { userId: a.id, date: new Date("2026-12-18T00:00:00Z") } } });
  check("end-of-day job closes the forgotten day, PENDING", closedNow.closed === 1 && d18?.status === "NO_CHECKOUT" && d18.reviewStatus === "PENDING", { closedNow, d18 });

  // P4: workers roster + daily marks
  const now = t("2026-12-16T05:00:00Z"); // 10:30 IST on the 16th
  const actA = { id: a.id, name: a.name, email: a.email, role: a.role };
  const actC = { id: c.id, name: c.name, email: c.email, role: c.role };
  check("add worker", (await addWorker(actA, site.id, { name: "Ramu", trade: "mistri", contractor: "Gupta" })).ok);
  check("duplicate worker refused", !(await addWorker(actA, site.id, { name: " ramu ", trade: "mistri" })).ok);
  check("unknown trade refused", !(await addWorker(actA, site.id, { name: "X", trade: "driver" })).ok);
  check("unassigned supervisor can not add", !(await addWorker(actC, site.id, { name: "Y", trade: "helper" })).ok);
  check("same name at another site is fine", (await addWorker(actA, other.id, { name: "Ramu", trade: "mistri" })).ok);
  await addWorker(actA, site.id, { name: "Shyam", trade: "helper" });
  const [ramu, shyam] = [await db.attWorker.findFirst({ where: { siteId: site.id, name: "Ramu" } }), await db.attWorker.findFirst({ where: { siteId: site.id, name: "Shyam" } })];
  check("rename to an existing worker refused", !(await updateWorker(actA, shyam!.id, { name: "Ramu", trade: "mistri" })).ok);
  check("mark today", (await markWorker(actA, ramu!.id, "2026-12-16", "HALF", now)).ok);
  check("mark yesterday", (await markWorker(actA, shyam!.id, "2026-12-15", "ABSENT", now)).ok);
  check("mark 3 days ago refused for supervisor", !(await markWorker(actA, ramu!.id, "2026-12-13", "PRESENT", now)).ok);
  check("mark tomorrow refused for supervisor", !(await markWorker(actA, ramu!.id, "2026-12-17", "PRESENT", now)).ok);
  check("admin may mark an old date", (await markWorker({ ...actA, role: "ADMIN" }, ramu!.id, "2026-12-13", "PRESENT", now)).ok);
  check("unassigned supervisor can not mark", !(await markWorker(actC, ramu!.id, "2026-12-16", "PRESENT", now)).ok);
  check("mark all present keeps the Half", (await markAllPresent(actA, site.id, "2026-12-16", now)).ok);
  const marks16 = await db.attWorkerMark.findMany({ where: { workerId: { in: [ramu!.id, shyam!.id] }, date: new Date("2026-12-16T00:00:00Z") } });
  check("Ramu stays HALF, Shyam became PRESENT", marks16.find((m) => m.workerId === ramu!.id)?.status === "HALF" && marks16.find((m) => m.workerId === shyam!.id)?.status === "PRESENT", marks16);
  check("clear a mark", (await markWorker(actA, shyam!.id, "2026-12-16", null, now)).ok && (await db.attWorkerMark.count({ where: { workerId: shyam!.id, date: new Date("2026-12-16T00:00:00Z") } })) === 0);
  check("deactivate, then marking is refused", (await setWorkerActive(actA, shyam!.id, false)).ok && !(await markWorker(actA, shyam!.id, "2026-12-16", "PRESENT", now)).ok);
  check("restore", (await setWorkerActive(actA, shyam!.id, true)).ok);

  // Device bound on first use
  const aNow = await db.user.findUnique({ where: { id: a.id } });
  check("device bound at first action", aNow?.deviceId === "device-aaaaaaaaaaaaaaaa" && !!aNow.deviceBoundAt, aNow);

  // P5: admin decisions + read side
  const admin = { id: adm.id, name: adm.name, email: adm.email, role: adm.role };
  const sup = { id: a.id, name: a.name, email: a.email, role: a.role };
  const day10 = await db.attDay.findUnique({ where: { userId_date: { userId: a.id, date: new Date("2026-12-10T00:00:00Z") } } });
  check("supervisor can not approve", !(await approveDay(sup, day10!.id)).ok);
  check("reject needs a reason", !(await rejectDay(admin, day10!.id, "  ")).ok);
  const queue = await getReviewQueue();
  check("pending days are in the review queue", queue.some((r) => r.id === day10!.id && r.flags.includes("Outside site")), queue.map((q) => q.id));
  check("reject with reason", (await rejectDay(admin, day10!.id, "photo kisi aur ki thi")).ok && (await db.attDay.findUnique({ where: { id: day10!.id } }))?.reviewStatus === "REJECTED");
  const day11 = await db.attDay.findUnique({ where: { userId_date: { userId: a.id, date: new Date("2026-12-11T00:00:00Z") } } });
  check("approve", (await approveDay(admin, day11!.id)).ok && (await db.attDay.findUnique({ where: { id: day11!.id } }))?.reviewStatus === "OK");
  const man = { userId: a.id, siteId: site.id, dateKey: "2026-12-08", checkIn: "09:30", checkOut: "18:00", reason: "phone kharab tha" };
  check("manual entry for a day nobody tapped", (await manualEntry(admin, man, t("2026-12-20T05:00:00Z"))).ok);
  const d8 = await db.attDay.findUnique({ where: { userId_date: { userId: a.id, date: new Date("2026-12-08T00:00:00Z") } } });
  check("manual day: MANUAL, 8.5 h, FULL, OK", d8?.status === "MANUAL" && d8.hoursWorked === 8.5 && d8.dayType === "FULL" && d8.reviewStatus === "OK", d8);
  check("manual: reason required", !(await manualEntry(admin, { ...man, reason: "" }, t("2026-12-20T05:00:00Z"))).ok);
  check("manual: check out before check in refused", !(await manualEntry(admin, { ...man, checkOut: "09:00" }, t("2026-12-20T05:00:00Z"))).ok);
  check("manual: future date refused", !(await manualEntry(admin, { ...man, dateKey: "2026-12-30" }, t("2026-12-20T05:00:00Z"))).ok);
  check("manual: unassigned site refused", !(await manualEntry(admin, { ...man, userId: c.id }, t("2026-12-20T05:00:00Z"))).ok);
  check("manual: supervisor can not", !(await manualEntry(sup, man, t("2026-12-20T05:00:00Z"))).ok);

  const grid = await getMonthGrid("2026-12", "2026-12-20", site.id);
  const rowA = grid.rows.find((r) => r.userId === a.id);
  const cell = (k: string) => rowA?.codes[Number(k.slice(8)) - 1];
  check("month grid: rejected R, manual P, Saturday with no day A, Sunday short S, future blank", cell("2026-12-10") === "R" && cell("2026-12-08") === "P" && cell("2026-12-12") === "A" && cell("2026-12-13") === "S" && cell("2026-12-21") === "", rowA?.codes);
  const rep = await getWorkersReport("2026-12", site.id);
  const ramuRow = rep?.perWorker.find((w) => w.name === "Ramu");
  check("workers report: Ramu half + present = 1.5 days, trade total", ramuRow?.days === 1.5 && rep?.byTrade.find((x) => x.trade === "mistri")?.days === 1.5, rep);
  check("reset phone", (await resetPhone(admin, a.id)).ok && (await db.user.findUnique({ where: { id: a.id } }))?.deviceId === null);
  check("reset phone: supervisor can not", !(await resetPhone(sup, b.id)).ok);

  // P6: holidays, photo retention
  check("holiday: supervisor can not add", !(await addHoliday(sup, "2026-12-09", "Test")).ok);
  check("holiday: add", (await addHoliday(admin, "2026-12-09", "TMP holiday")).ok);
  check("holiday: bad date refused", !(await addHoliday(admin, "2026-13-40", "x")).ok);
  const hr = await recordAttendanceEvent(base({ now: t("2026-12-09T04:00:00Z") }));
  check("check in on a listed holiday: Holiday work flag", hr.ok && hr.flags.includes("Holiday work"), hr);
  check("holiday: remove", (await removeHoliday(admin, "2026-12-09")).ok && !(await removeHoliday(admin, "2026-12-09")).ok);

  const oldDay = await db.attDay.create({ data: { userId: a.id, siteId: site.id, date: new Date("2026-08-01T00:00:00Z"), checkInAt: t("2026-08-01T04:00:00Z"), status: "NO_CHECKOUT" } });
  const mk = (key: string, when: string, withKeys: boolean) => db.attEvent.create({ data: { dayId: oldDay.id, type: "CHECK_IN", idempotencyKey: key, serverTime: t(when), siteId: site.id, flags: [], photoKey: withKeys ? `attendance/x/${key}.jpg` : null, thumbKey: withKeys ? `attendance/x/${key}-t.jpg` : null } });
  const oldEv = await mk("11111111-1111-4111-8111-111111111111", "2026-08-01T04:00:00Z", true);
  const newEv = await mk("22222222-2222-4222-8222-222222222222", "2026-12-15T04:00:00Z", true);
  const failing = await purgeOldPhotos({ now: t("2026-12-16T00:00:00Z"), deleteObject: async () => { throw new Error("storage down"); } });
  const afterFail = await db.attEvent.findUnique({ where: { id: oldEv.id } });
  check("retention: storage failure keeps the keys for the next run", failing.failed >= 1 && !!afterFail?.photoKey, { failing, afterFail });
  const deleted: string[] = [];
  const ok = await purgeOldPhotos({ now: t("2026-12-16T00:00:00Z"), deleteObject: async (k) => void deleted.push(k) });
  const [oldAfter, newAfter] = await Promise.all([db.attEvent.findUnique({ where: { id: oldEv.id } }), db.attEvent.findUnique({ where: { id: newEv.id } })]);
  check("retention: old photo + thumb deleted and keys nulled, row kept; recent one untouched", ok.purged >= 1 && oldAfter?.photoKey === null && oldAfter.thumbKey === null && !!newAfter?.photoKey && deleted.includes(`attendance/x/11111111-1111-4111-8111-111111111111.jpg`) && !deleted.some((k) => k.includes("2222")), { ok, deleted, oldAfter, newAfter });
}

main()
  .catch((e) => { failures++; console.error(e); })
  .finally(async () => {
    await cleanup();
    const left = {
      users: await db.user.count({ where: { username: { in: USERNAMES } } }),
      sites: await db.site.count({ where: { sourceKey: { startsWith: SITE_KEY } } }),
      days: await db.attDay.count({ where: { user: { username: { in: USERNAMES } } } }),
    };
    console.log("Fixture leftovers after cleanup:", JSON.stringify(left));
    await db.$disconnect();
    process.exit(failures ? 1 : 0);
  });
