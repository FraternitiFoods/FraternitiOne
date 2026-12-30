import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { writeAuditEvent } from "@/lib/audit";
import type { CurrentUser } from "@/lib/session";
import { memberWhere, settingsUpsert } from "./groups";
import { leavesClash, parseLeaveInput, type LeaveHalf } from "./leave";
import { dbDateOf, isLate, istDateKey } from "./rules";

/** Company leave: apply, cancel, decide. Every change is audit-logged. No `server-only`: scripts can run it. */
export type Result = { ok: true } | { ok: false; error: string };
type Actor = Pick<CurrentUser, "id" | "name" | "email" | "role">;
const fail = (error: string): Result => ({ ok: false, error });
const NOT_ADMIN = "You do not have permission to do this.";
const keyOf = (d: Date) => d.toISOString().slice(0, 10);

/** Whether a day counts as late depends on an approved first-half leave, so it is worked out again when such a leave is approved or taken back. */
async function refreshLate(tx: Prisma.TransactionClient, leave: { userId: string; fromDate: Date; half: LeaveHalf | null }, approved: boolean): Promise<void> {
  if (leave.half !== "FIRST") return;
  const day = await tx.attDay.findUnique({ where: { userId_date: { userId: leave.userId, date: leave.fromDate } } });
  if (!day?.checkInAt || day.group !== "COMPANY") return;
  const s = await tx.attSetting.upsert(settingsUpsert("COMPANY"));
  await tx.attDay.update({ where: { id: day.id }, data: { late: !approved && isLate(day.checkInAt, s.shiftStart, s.lateAfterMinutes) } });
}

async function create(actor: Actor, userId: string, raw: unknown, now: Date, byAdmin: boolean): Promise<Result> {
  const parsed = parseLeaveInput(raw, istDateKey(now), byAdmin);
  if (!parsed.ok) return fail(parsed.error);
  const d = parsed.data;
  return db.$transaction(async (tx): Promise<Result> => {
    // Locks the person's row, so a double tap (or two phones) can not create the same leave twice.
    await tx.$queryRaw`SELECT 1 FROM "User" WHERE "id" = ${userId} FOR UPDATE`;
    const [person, near] = await Promise.all([
      tx.user.findFirst({ where: { id: userId, isActive: true, ...memberWhere("COMPANY", true) }, select: { id: true } }),
      tx.attLeave.findMany({ where: { userId, status: { in: ["PENDING", "APPROVED"] }, fromDate: { lte: dbDateOf(d.to) }, toDate: { gte: dbDateOf(d.from) } }, select: { fromDate: true, toDate: true, half: true } }),
    ]);
    if (!person) return fail("Company attendance is not switched on for this account.");
    if (near.some((l) => leavesClash(d, { from: keyOf(l.fromDate), to: keyOf(l.toDate), half: l.half }))) return fail("There is already a leave on one of these dates.");
    const decided = byAdmin ? { status: "APPROVED" as const, decidedById: actor.id, decidedBy: actor.name, decidedAt: now } : {};
    const saved = await tx.attLeave.create({ data: { userId, type: d.type, half: d.half, fromDate: dbDateOf(d.from), toDate: dbDateOf(d.to), reason: d.reason, ...decided } });
    if (byAdmin) await refreshLate(tx, saved, true);
    await writeAuditEvent(tx, { actor, entityType: "AttLeave", entityId: saved.id, action: "CREATE", newValue: { userId, ...d, status: saved.status }, reference: byAdmin ? "Leave added by Admin" : "Leave applied" });
    return { ok: true };
  });
}

export const applyForLeave = (actor: Actor, raw: unknown, now: Date = new Date()): Promise<Result> => create(actor, actor.id, raw, now, false);

/** An Admin enters a leave for someone (told on the phone): approved straight away. */
export async function addLeaveFor(actor: Actor, userId: string, raw: unknown, now: Date = new Date()): Promise<Result> {
  return actor.role === "ADMIN" ? create(actor, userId, raw, now, true) : fail(NOT_ADMIN);
}

/** The status check is part of the update, so two people deciding at the same time can not both win. */
async function move(actor: Actor, id: string, from: ("PENDING" | "APPROVED")[], to: "APPROVED" | "REJECTED" | "CANCELLED", opts: { ownerId?: string; note?: string; reference: string; gone: string }, now: Date): Promise<Result> {
  if (typeof id !== "string") return fail("Invalid input.");
  return db.$transaction(async (tx): Promise<Result> => {
    const old = await tx.attLeave.findFirst({ where: { id, ...(opts.ownerId ? { userId: opts.ownerId } : {}) } });
    if (!old) return fail("Leave not found. Refresh the page.");
    const byOwner = !!opts.ownerId;
    const done = await tx.attLeave.updateMany({
      where: { id, status: { in: from } },
      data: { status: to, ...(byOwner ? {} : { decidedById: actor.id, decidedBy: actor.name, decidedAt: now, decisionNote: opts.note || null }) },
    });
    if (done.count === 0) return fail(opts.gone);
    if (to === "APPROVED" || old.status === "APPROVED") await refreshLate(tx, old, to === "APPROVED");
    await writeAuditEvent(tx, { actor, entityType: "AttLeave", entityId: id, action: "UPDATE", oldValue: { status: old.status }, newValue: { status: to, ...(opts.note ? { note: opts.note } : {}) }, reference: opts.reference });
    return { ok: true };
  });
}

export const cancelMyLeave = (actor: Actor, id: string, now: Date = new Date()): Promise<Result> =>
  move(actor, id, ["PENDING"], "CANCELLED", { ownerId: actor.id, reference: "Leave cancelled by employee", gone: "This leave was already decided. Ask Admin to change it." }, now);

export async function decideLeave(actor: Actor, id: string, approve: boolean, note = "", now: Date = new Date()): Promise<Result> {
  if (actor.role !== "ADMIN") return fail(NOT_ADMIN);
  const why = typeof note === "string" ? note.trim().slice(0, 300) : "";
  if (!approve && why.length < 3) return fail("Write a reason for rejecting (at least 3 characters).");
  return move(actor, id, ["PENDING"], approve ? "APPROVED" : "REJECTED", { note: why, reference: approve ? "Leave approved" : "Leave rejected", gone: "This leave was already decided. Refresh the page." }, now);
}

/** Admin takes back an approved leave. */
export async function removeLeave(actor: Actor, id: string, now: Date = new Date()): Promise<Result> {
  if (actor.role !== "ADMIN") return fail(NOT_ADMIN);
  return move(actor, id, ["PENDING", "APPROVED"], "CANCELLED", { reference: "Leave removed by Admin", gone: "This leave is not active any more. Refresh the page." }, now);
}
