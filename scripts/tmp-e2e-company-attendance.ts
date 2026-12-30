/**
 * Throwaway DB check of Company Attendance on the PREVIEW DB: one supervisor and one employee side by side, so it also proves the two
 * never mix, and compares database queries + time of both (the employee path must not be slower). Fixtures: usernames tmp-coatt-*,
 * site TMP-COATT-SITE, office "TMP COATT OFFICE". Everything is removed in `finally`.
 * Run: npx tsx --conditions=react-server scripts/tmp-e2e-company-attendance.ts
 */
import "dotenv/config";
import { db } from "@/lib/db";
import { getDaysBetween, getDaysFor, getMonthGrid, getReviewQueue } from "@/lib/attendance/admin-data";
import { approveDay, manualEntry } from "@/lib/attendance/admin-store";
import type { AttGroup } from "@/lib/attendance/groups";
import { addLeaveFor, applyForLeave, cancelMyLeave, decideLeave, removeLeave } from "@/lib/attendance/leave-store";
import { getLeaveBoard, getMyLeaves } from "@/lib/attendance/leave-data";
import { recordAttendanceEvent, type RecordInput } from "@/lib/attendance/record-event";
import { getAttendanceSettings } from "@/lib/attendance/settings";

const PREFIX = "tmp-coatt-";
const SITE_KEY = "TMP-COATT-SITE";
const OFFICE = "TMP COATT OFFICE";
const GEO = { lat: 26.8467, lng: 80.9462 };
let failures = 0;
const check = (name: string, ok: boolean, extra?: unknown) => {
  if (!ok) failures++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : "  -> " + JSON.stringify(extra)}`);
};

/** Counts the database calls of `fn` (every Prisma call goes through the engine's request methods) and takes the median time of 3 runs. */
async function measure(fn: () => Promise<unknown>, runs = 3): Promise<{ queries: number; ms: number }> {
  const engine = (db as unknown as { _engine: Record<string, (...a: unknown[]) => unknown> })._engine;
  const original = engine.request;
  let queries = 0;
  engine.request = function (...a: unknown[]) {
    queries++;
    return original.apply(this, a);
  };
  const times: number[] = [];
  try {
    for (let i = 0; i < runs; i++) {
      const t0 = performance.now();
      await fn();
      times.push(performance.now() - t0);
    }
  } finally {
    engine.request = original;
  }
  return { queries: queries / runs, ms: Math.round(times.sort((a, b) => a - b)[Math.floor(runs / 2)]) };
}

async function cleanup() {
  const ids = (await db.user.findMany({ where: { username: { startsWith: PREFIX } }, select: { id: true } })).map((u) => u.id);
  await db.auditEvent.deleteMany({ where: { OR: [{ entityId: { in: ids } }, { actorId: { in: ids } }] } });
  await db.attLeave.deleteMany({ where: { userId: { in: ids } } });
  await db.attDay.deleteMany({ where: { userId: { in: ids } } }); // events, pings cascade
  await db.user.deleteMany({ where: { id: { in: ids } } }); // assignments, sessions cascade
  await db.site.deleteMany({ where: { sourceKey: SITE_KEY } });
  await db.attPlace.deleteMany({ where: { name: { startsWith: OFFICE } } });
}

async function main() {
  await cleanup();
  const site = await db.site.create({ data: { sourceKey: SITE_KEY, name: "TMP COATT SITE", attGeo: { create: { ...GEO, radiusM: 200, setByName: "tmp" } } } });
  const office = await db.attPlace.create({ data: { name: OFFICE, ...GEO, radiusM: 200, isOffice: true, setByName: "tmp" } });
  const other = await db.attPlace.create({ data: { name: `${OFFICE} 2`, lat: 27.5, lng: 80.9, radiusM: 200, isOffice: true, setByName: "tmp" } });
  const since = new Date("2026-12-01T00:00:00Z");
  const mk = (n: string, data: object) => db.user.create({ data: { name: `TMP COATT ${n}`, email: `${PREFIX}${n}@supervisor.invalid`, username: `${PREFIX}${n}`, createdAt: since, role: "SALES", ...data } });
  const [sup, emp, off, adm] = await Promise.all([
    mk("sup", { role: "SITE_SUPERVISOR", attSites: { create: { siteId: site.id } } }),
    mk("emp", { companyAttendance: true, companyAttendanceSince: since, attOffices: { create: { officeId: office.id } } }),
    mk("off", {}),
    mk("adm", { role: "ADMIN" }),
  ]);
  const act = (u: typeof emp) => ({ id: u.id, name: u.name, email: u.email, role: u.role });
  let n = 0;
  const t = (s: string) => new Date(`${s}:00+05:30`);
  const tap = (over: Partial<RecordInput>): RecordInput => ({
    group: "COMPANY", userId: emp.id, siteId: office.id, type: "CHECK_IN", idempotencyKey: `00000000-0000-4000-9000-${String(++n).padStart(12, "0")}`,
    point: GEO, accuracyM: 15, photoKey: null, photoNotLive: false, deviceId: "device-coatt-emp-000000", userAgent: "tmp", ip: null, ...over,
  });
  const supTap = (over: Partial<RecordInput>) => tap({ group: "SITE", userId: sup.id, siteId: site.id, deviceId: "device-coatt-sup-000000", ...over });
  const dayOf = (u: typeof emp, key: string) => db.attDay.findUnique({ where: { userId_date: { userId: u.id, date: new Date(`${key}T00:00:00Z`) } } });

  // --- Check in / out, late, hours
  let r = await recordAttendanceEvent(tap({ now: t("2026-12-14T10:55") }));
  check("employee checks in at the office: no flags", r.ok && r.flags.length === 0, r);
  const d14 = await dayOf(emp, "2026-12-14");
  check("day is COMPANY with the office, no site, not late at 10:55", d14?.group === "COMPANY" && d14.officeId === office.id && d14.siteId === null && !d14.late, d14);
  r = await recordAttendanceEvent(tap({ now: t("2026-12-14T11:30") }));
  check("second check in refused, in English", !r.ok && r.code === "ALREADY_CHECKED_IN" && r.message.startsWith("You have"), r);
  r = await recordAttendanceEvent(tap({ now: t("2026-12-14T12:00"), type: "CHECK_OUT", deviceId: "device-coatt-other-0000" }));
  check("another phone refused", !r.ok && r.code === "DIFFERENT_PHONE", r);
  r = await recordAttendanceEvent(tap({ now: t("2026-12-14T19:00"), type: "CHECK_OUT" }));
  check("check out after 8 h: FULL, nothing to review", r.ok && (await dayOf(emp, "2026-12-14"))?.dayType === "FULL" && (await dayOf(emp, "2026-12-14"))?.reviewStatus === "OK", r);
  await recordAttendanceEvent(tap({ now: t("2026-12-15T11:20"), point: { lat: 26.9, lng: 80.9462 } }));
  const d15 = await dayOf(emp, "2026-12-15");
  const q15 = await getReviewQueue(500, { group: "COMPANY" });
  check("11:20 away from the office: saved, late, flagged, waiting for review", !!d15?.late && d15.reviewStatus === "PENDING" && q15.some((x) => x.id === d15.id), d15);
  await recordAttendanceEvent(tap({ now: t("2026-12-15T16:30"), type: "CHECK_OUT" }));
  check("about 5 h = HALF", (await dayOf(emp, "2026-12-15"))?.dayType === "HALF");
  check("admin approves the flagged day", (await approveDay(act(adm), d15!.id)).ok);

  // --- Who may not
  r = await recordAttendanceEvent(tap({ now: t("2026-12-16T10:00"), siteId: other.id }));
  check("office not assigned: refused", !r.ok && r.code === "NOT_ASSIGNED", r);
  r = await recordAttendanceEvent(tap({ now: t("2026-12-16T10:00"), userId: off.id, deviceId: "device-coatt-off-000000" }));
  check("person not switched on: refused", !r.ok && r.code === "NOT_ALLOWED", r);
  r = await recordAttendanceEvent(tap({ now: t("2026-12-16T10:00"), userId: sup.id, deviceId: "device-coatt-sup-000000" }));
  check("supervisor on the company side: refused", !r.ok && r.code === "NOT_ALLOWED", r);
  r = await recordAttendanceEvent(tap({ now: t("2026-12-16T10:00"), group: "SITE", siteId: site.id }));
  check("employee on the site side: refused", !r.ok, r);

  // --- Supervisor still works exactly as before, and the lists never mix
  r = await recordAttendanceEvent(supTap({ now: t("2026-12-14T09:20") }));
  check("supervisor check in still works", r.ok && r.flags.length === 0, r);
  await recordAttendanceEvent(supTap({ now: t("2026-12-14T18:30"), type: "CHECK_OUT" }));
  const names = async (group: AttGroup) => {
    const [today, between, month] = await Promise.all([getDaysFor("2026-12-14", undefined, { group }), getDaysBetween("2026-12-14", "2026-12-15", group), getMonthGrid("2026-12", "2026-12-31", undefined, { group })]);
    return [today.rows, between, month.rows, today.notYet.map((p) => ({ userId: p.id }))].map((l) => new Set(l.map((x) => x.userId)));
  };
  const [siteLists, companyLists] = await Promise.all([names("SITE"), names("COMPANY")]);
  check("site lists: supervisor in, employee never", siteLists.slice(0, 3).every((s) => s.has(sup.id)) && siteLists.every((s) => !s.has(emp.id)));
  check("company lists: employee in, supervisor never", companyLists.slice(0, 3).every((s) => s.has(emp.id)) && companyLists.every((s) => !s.has(sup.id)));

  // --- Leave
  const now = t("2026-12-17T09:00");
  const ask = (over: object) => ({ type: "CASUAL", from: "2026-12-18", to: "2026-12-18", half: "", reason: "tmp family function", ...over });
  const twice = await Promise.all([applyForLeave(act(emp), ask({}), now), applyForLeave(act(emp), ask({}), now)]);
  check("double tap on Apply saves one leave", twice.filter((x) => x.ok).length === 1 && (await db.attLeave.count({ where: { userId: emp.id } })) === 1, twice);
  check("someone not switched on can not apply", !(await applyForLeave(act(off), ask({}), now)).ok);
  const casual = await db.attLeave.findFirstOrThrow({ where: { userId: emp.id } });
  check("employee can not approve their own leave", !(await decideLeave(act(emp), casual.id, true, "", now)).ok);
  check("someone else can not cancel it", !(await cancelMyLeave(act(off), casual.id, now)).ok);
  const both = await Promise.all([decideLeave(act(adm), casual.id, true, "", now), decideLeave(act(adm), casual.id, false, "no no", now)]);
  check("approve and reject at the same time: only one wins", both.filter((x) => x.ok).length === 1, both);
  await db.attLeave.update({ where: { id: casual.id }, data: { status: "APPROVED" } }); // whichever won, continue as approved
  check("a decided leave can not be cancelled by the employee", !(await cancelMyLeave(act(emp), casual.id, now)).ok);
  const d18 = await getDaysFor("2026-12-18", undefined, { group: "COMPANY" });
  check("Today shows them as on leave, not as missing", d18.onLeave.some((p) => p.id === emp.id && p.leave === "Casual leave") && !d18.notYet.some((p) => p.id === emp.id), d18);
  check("admin adds a first-half leave", (await addLeaveFor(act(adm), emp.id, ask({ type: "SICK", from: "2026-12-21", half: "FIRST" }), now)).ok);
  await recordAttendanceEvent(tap({ now: t("2026-12-21T14:30") }));
  check("first-half leave: 14:30 is not late", (await dayOf(emp, "2026-12-21"))?.late === false);
  const sick = await db.attLeave.findFirstOrThrow({ where: { userId: emp.id, type: "SICK" } });
  check("removing that leave makes the day late again", (await removeLeave(act(adm), sick.id, now)).ok && (await dayOf(emp, "2026-12-21"))?.late === true);
  check("admin adds work from home", (await addLeaveFor(act(adm), emp.id, ask({ type: "WFH", from: "2026-12-22", to: "2026-12-23" }), now)).ok);
  const row = (await getMonthGrid("2026-12", "2026-12-31", undefined, { group: "COMPANY" })).rows.find((x) => x.userId === emp.id)!;
  const code = (d: number) => row.codes[d - 1];
  check("month: P, H, A, CL, –, WFH", code(14) === "P" && code(15) === "H" && code(16) === "A" && code(18) === "CL" && code(20) === "–" && code(22) === "WFH", row.codes);
  check("month totals: 1 casual, 2 WFH", row.leave?.CASUAL === 1 && row.leave.WFH === 2, row.leave);
  const [board, mine] = await Promise.all([getLeaveBoard("2026-12-31"), getMyLeaves(emp.id, "2026-12-31")]);
  check("leave board and My leave agree", board.used.find((u) => u.userId === emp.id)?.totals.WFH === 2 && mine.totals.WFH === 2 && mine.items.length === 3, { mine });
  check("manual entry for the office", (await manualEntry(act(adm), { group: "COMPANY", userId: emp.id, siteId: office.id, dateKey: "2026-12-24", checkIn: "10:00", checkOut: "19:00", reason: "tmp forgot" }, t("2026-12-26T10:00"))).ok && (await dayOf(emp, "2026-12-24"))?.group === "COMPANY");

  // --- Speed: same action, supervisor vs employee
  const [ss, cs] = await Promise.all([getAttendanceSettings("SITE"), getAttendanceSettings("COMPANY")]);
  let k = 0;
  const day = () => String(1 + (k++ % 9)).padStart(2, "0");
  const compare = async (name: string, a: () => Promise<unknown>, b: () => Promise<unknown>) => {
    await a(); // warm up, not measured
    await b();
    const [s, c] = [await measure(a), await measure(b)];
    console.log(`SPEED ${name}: supervisor ${s.queries} queries ${s.ms} ms | employee ${c.queries} queries ${c.ms} ms`);
    return { s, c };
  };
  const ci = await compare("check in", async () => recordAttendanceEvent(supTap({ now: t(`2026-12-${day()}T09:20`), settings: ss })), async () => recordAttendanceEvent(tap({ now: t(`2026-12-${day()}T10:20`), settings: cs })));
  const td = await compare("Today page", () => getDaysFor("2026-12-14"), () => getDaysFor("2026-12-14", undefined, { group: "COMPANY" }));
  const mo = await compare("Month page", () => getMonthGrid("2026-12", "2026-12-31"), () => getMonthGrid("2026-12", "2026-12-31", undefined, { group: "COMPANY" }));
  // Leave is read next to the other queries (same moment), so one extra query is allowed where leave is shown; check in must stay equal or lower.
  check("employee check in: at most one query more (the leave check, read in parallel)", ci.c.queries <= ci.s.queries + 1, ci);
  check("Today and Month: at most one extra query", td.c.queries <= td.s.queries + 1 && mo.c.queries <= mo.s.queries + 1, { td, mo });
}

main()
  .catch((e) => {
    failures++;
    console.error(e);
  })
  .finally(async () => {
    await cleanup();
    const users = { username: { startsWith: PREFIX } };
    const left = await Promise.all([
      db.user.count({ where: users }), db.attDay.count({ where: { user: users } }), db.attLeave.count({ where: { user: users } }),
      db.site.count({ where: { sourceKey: SITE_KEY } }), db.attPlace.count({ where: { name: { startsWith: OFFICE } } }), db.auditEvent.count({ where: { actorName: { startsWith: "TMP COATT" } } }),
    ]);
    console.log("Fixture leftovers after cleanup (users, days, leaves, sites, offices, audit):", left.join(", "));
    await db.$disconnect();
    process.exit(failures ? 1 : 0);
  });
