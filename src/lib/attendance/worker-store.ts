import { db } from "@/lib/db";
import { writeAuditEvent } from "@/lib/audit";
import type { CurrentUser } from "@/lib/session";
import { dbDateOf, isValidDateKey } from "./rules";
import { canEditMarkDate, isMark, parseWorkerInput, sameWorker, type Mark } from "./workers";

/**
 * Worker roster and daily marks (docs/attendance-plan.md section 8). The supervisor does it for the workers; a
 * supervisor only ever touches workers of a site they are assigned to, Admin any. No `server-only` so scripts can run it.
 */
export type Result = { ok: true } | { ok: false; error: string };
const fail = (error: string): Result => ({ ok: false, error });

type Actor = Pick<CurrentUser, "id" | "name" | "email" | "role">;

async function canWorkOnSite(actor: Actor, siteId: string): Promise<boolean> {
  if (actor.role === "ADMIN") return !!(await db.site.findFirst({ where: { id: siteId, isActive: true }, select: { id: true } }));
  if (actor.role !== "SITE_SUPERVISOR") return false;
  const user = await db.user.findUnique({ where: { id: actor.id }, select: { isActive: true } });
  if (!user?.isActive) return false;
  return !!(await db.attSupervisorSite.findUnique({ where: { userId_siteId: { userId: actor.id, siteId } }, select: { siteId: true } }));
}

const NO_ACCESS = "Ye site aapko assign nahi hai.";

export async function addWorker(actor: Actor, siteId: string, raw: unknown): Promise<Result> {
  const parsed = parseWorkerInput(raw);
  if (!parsed.ok) return fail(parsed.error);
  if (!(await canWorkOnSite(actor, siteId))) return fail(NO_ACCESS);
  const active = await db.attWorker.findMany({ where: { siteId, active: true }, select: { name: true, trade: true } });
  if (active.some((w) => sameWorker(w, parsed.data))) return fail("Ye mazdoor is site par pehle se hai.");
  const created = await db.attWorker.create({ data: { siteId, ...parsed.data } });
  await writeAuditEvent(db, { actor, entityType: "AttWorker", entityId: created.id, action: "CREATE", newValue: { siteId, ...parsed.data } });
  return { ok: true };
}

export async function updateWorker(actor: Actor, workerId: string, raw: unknown): Promise<Result> {
  const parsed = parseWorkerInput(raw);
  if (!parsed.ok) return fail(parsed.error);
  const worker = await db.attWorker.findUnique({ where: { id: workerId } });
  if (!worker || !(await canWorkOnSite(actor, worker.siteId))) return fail(NO_ACCESS);
  const others = await db.attWorker.findMany({ where: { siteId: worker.siteId, active: true, id: { not: workerId } }, select: { name: true, trade: true } });
  if (others.some((w) => sameWorker(w, parsed.data))) return fail("Ye mazdoor is site par pehle se hai.");
  await db.attWorker.update({ where: { id: workerId }, data: parsed.data });
  await writeAuditEvent(db, {
    actor, entityType: "AttWorker", entityId: workerId, action: "UPDATE",
    oldValue: { name: worker.name, trade: worker.trade, contractor: worker.contractor }, newValue: parsed.data,
  });
  return { ok: true };
}

/** Deactivate (history kept) or bring back. A worker lives at one site at a time: moving sites = deactivate here, add there. */
export async function setWorkerActive(actor: Actor, workerId: string, active: boolean): Promise<Result> {
  const worker = await db.attWorker.findUnique({ where: { id: workerId } });
  if (!worker || !(await canWorkOnSite(actor, worker.siteId))) return fail(NO_ACCESS);
  if (active) {
    const same = await db.attWorker.findMany({ where: { siteId: worker.siteId, active: true, id: { not: workerId } }, select: { name: true, trade: true } });
    if (same.some((w) => sameWorker(w, worker))) return fail("Ye mazdoor is site par pehle se hai.");
  }
  await db.attWorker.update({ where: { id: workerId }, data: { active } });
  await writeAuditEvent(db, { actor, entityType: "AttWorker", entityId: workerId, action: "UPDATE", oldValue: { active: worker.active }, newValue: { active } });
  return { ok: true };
}

const validKey = isValidDateKey;

/** status null = clear the mark. */
export async function markWorker(actor: Actor, workerId: string, dateKey: string, status: Mark | null, now: Date = new Date()): Promise<Result> {
  if (!validKey(dateKey) || (status !== null && !isMark(status))) return fail("Galat input.");
  if (!canEditMarkDate(actor.role, dateKey, now)) return fail("Sirf aaj aur kal ki attendance badal sakte ho. Purani ke liye Admin se kaho.");
  const worker = await db.attWorker.findUnique({ where: { id: workerId } });
  if (!worker || !worker.active || !(await canWorkOnSite(actor, worker.siteId))) return fail(NO_ACCESS);
  const date = dbDateOf(dateKey);
  if (status === null) {
    await db.attWorkerMark.deleteMany({ where: { workerId, date } });
  } else {
    await db.attWorkerMark.upsert({
      where: { workerId_date: { workerId, date } },
      create: { workerId, date, status, markedById: actor.id, markedByName: actor.name },
      update: { status, markedById: actor.id, markedByName: actor.name, markedAt: now },
    });
  }
  return { ok: true };
}

/** Marks every active worker of the site who has no mark yet as Present. Existing Half / Absent marks are never overwritten. */
export async function markAllPresent(actor: Actor, siteId: string, dateKey: string, now: Date = new Date()): Promise<Result> {
  if (!validKey(dateKey)) return fail("Galat input.");
  if (!canEditMarkDate(actor.role, dateKey, now)) return fail("Sirf aaj aur kal ki attendance badal sakte ho. Purani ke liye Admin se kaho.");
  if (!(await canWorkOnSite(actor, siteId))) return fail(NO_ACCESS);
  const date = dbDateOf(dateKey);
  const workers = await db.attWorker.findMany({ where: { siteId, active: true, marks: { none: { date } } }, select: { id: true } });
  if (workers.length === 0) return { ok: true };
  await db.attWorkerMark.createMany({
    data: workers.map((w) => ({ workerId: w.id, date, status: "PRESENT" as const, markedById: actor.id, markedByName: actor.name, markedAt: now })),
    skipDuplicates: true,
  });
  return { ok: true };
}
