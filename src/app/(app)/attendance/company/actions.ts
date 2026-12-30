"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { writeAuditEvent } from "@/lib/audit";
import { requireAttendanceAdminActor } from "@/lib/attendance/access";
import * as leaveStore from "@/lib/attendance/leave-store";
import { MY_ATTENDANCE_PATH } from "@/lib/role-access";
import type { CurrentUser } from "@/lib/session";

/** Company side only: who is an employee, their offices, and leave. Settings, places and review share ../actions.ts. */
export type ActionResult = { ok: true } | { ok: false; error: string };
const fail = (error: string): ActionResult => ({ ok: false, error });
const GENERIC = "Something went wrong. Please try again.";
const REFERENCE = "Attendance > Company > Employees";

async function run(fn: () => Promise<ActionResult>): Promise<ActionResult> {
  try {
    const r = await fn();
    if (r.ok) revalidatePath("/attendance/company", "layout");
    return r;
  } catch (e) {
    if (e instanceof Error && e.message.startsWith("You do not have permission")) return fail(e.message);
    console.error("[attendance]", e);
    return fail(GENERIC);
  }
}
const asAdmin = (fn: (admin: CurrentUser) => Promise<ActionResult>) => run(async () => fn(await requireAttendanceAdminActor()));

/** Any active user except a site supervisor. */
const personOrNull = (userId: string) =>
  typeof userId !== "string"
    ? null
    : db.user.findFirst({ where: { id: userId, role: { not: "SITE_SUPERVISOR" } }, select: { id: true, role: true, isActive: true, companyAttendance: true, isTestSupervisor: true, attOffices: { select: { officeId: true } } } });

async function validOffices(officeIds: unknown): Promise<string[] | null> {
  if (!Array.isArray(officeIds) || officeIds.length === 0 || officeIds.some((x) => typeof x !== "string")) return null;
  const ids = [...new Set(officeIds as string[])];
  return (await db.attPlace.count({ where: { id: { in: ids }, isOffice: true } })) === ids.length ? ids : null;
}

/** Switches Company Attendance ON (with offices), or only changes the offices of someone who is already ON. */
export async function saveEmployee(userId: string, officeIds: string[]): Promise<ActionResult> {
  return asAdmin(async (admin) => {
    const [person, ids] = await Promise.all([personOrNull(userId), validOffices(officeIds)]);
    if (!person) return fail("Person not found.");
    if (!person.isActive) return fail("This account is inactive. Activate it in Manage users first.");
    if (!ids) return fail("Pick at least one office.");
    await db.$transaction(async (tx) => {
      if (!person.companyAttendance) await tx.user.update({ where: { id: userId }, data: { companyAttendance: true, companyAttendanceSince: new Date(), companyAttendanceEnded: null } });
      await tx.attEmployeeOffice.deleteMany({ where: { userId, officeId: { notIn: ids } } });
      await tx.attEmployeeOffice.createMany({ data: ids.map((officeId) => ({ userId, officeId })), skipDuplicates: true });
      await writeAuditEvent(tx, {
        actor: admin, entityType: "User", entityId: userId, action: "UPDATE", reference: REFERENCE,
        oldValue: { companyAttendance: person.companyAttendance, officeIds: person.attOffices.map((o) => o.officeId) },
        newValue: { companyAttendance: true, officeIds: ids },
      });
    });
    return { ok: true };
  });
}

/** Switches a person OFF: their history stays, tracking stops and their logins end (the app keeps people logged in for a long time). */
export async function removeEmployee(userId: string): Promise<ActionResult> {
  return asAdmin(async (admin) => {
    const person = await personOrNull(userId);
    if (!person?.companyAttendance) return fail("Person not found.");
    await db.$transaction(async (tx) => {
      await tx.user.update({ where: { id: userId }, data: { companyAttendance: false, companyAttendanceEnded: new Date() } });
      await tx.attDay.updateMany({ where: { userId, group: "COMPANY", trackingTokenHash: { not: null } }, data: { trackingTokenHash: null } });
      if (person.role !== "ADMIN") await tx.session.deleteMany({ where: { userId } });
      await writeAuditEvent(tx, { actor: admin, entityType: "User", entityId: userId, action: "UPDATE", reference: REFERENCE, oldValue: { companyAttendance: true }, newValue: { companyAttendance: false } });
    });
    return { ok: true };
  });
}

/** A test employee works normally in the app but is left out of the Google Sheet, every email and the exports. */
export async function setEmployeeTest(userId: string, isTest: boolean): Promise<ActionResult> {
  return asAdmin(async (admin) => {
    const person = await personOrNull(userId);
    if (!person || typeof isTest !== "boolean") return fail("Person not found.");
    await db.$transaction(async (tx) => {
      await tx.user.update({ where: { id: userId }, data: { isTestSupervisor: isTest } });
      await writeAuditEvent(tx, { actor: admin, entityType: "User", entityId: userId, action: "UPDATE", reference: REFERENCE, oldValue: { isTest: person.isTestSupervisor }, newValue: { isTest } });
    });
    return { ok: true };
  });
}

// ---- Leave (rules in lib/attendance/leave.ts, writes in leave-store.ts) ----
async function asEmployee(fn: (user: CurrentUser) => Promise<ActionResult>): Promise<ActionResult> {
  const r = await run(async () => fn(await requireUser()));
  if (r.ok) revalidatePath(MY_ATTENDANCE_PATH);
  return r;
}
export async function applyLeaveAction(raw: unknown): Promise<ActionResult> {
  return asEmployee((u) => leaveStore.applyForLeave(u, raw));
}
export async function cancelMyLeaveAction(id: string): Promise<ActionResult> {
  return asEmployee((u) => leaveStore.cancelMyLeave(u, id));
}
export async function decideLeaveAction(id: string, approve: boolean, note: string): Promise<ActionResult> {
  return asAdmin((a) => leaveStore.decideLeave(a, id, approve === true, note));
}
export async function addLeaveForAction(userId: string, raw: unknown): Promise<ActionResult> {
  return asAdmin((a) => leaveStore.addLeaveFor(a, userId, raw));
}
export async function removeLeaveAction(id: string): Promise<ActionResult> {
  return asAdmin((a) => leaveStore.removeLeave(a, id));
}
