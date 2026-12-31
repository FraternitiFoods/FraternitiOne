import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { writeAuditEvent } from "@/lib/audit";
import type { CurrentUser } from "@/lib/session";
import { computeDay, dbDateOf, isLate, isSunday, isValidDateKey, istDateKey } from "./rules";
import { parseClock } from "./admin-rules";
import { memberWhere, settingsUpsert, wording, type AttGroup } from "./groups";

/** Admin decisions on attendance rows (docs/attendance-plan.md section 10). Every one is audit-logged. No `server-only`: scripts can run it. */
export type Result = { ok: true } | { ok: false; error: string };
const fail = (error: string): Result => ({ ok: false, error });
type Actor = Pick<CurrentUser, "id" | "name" | "email" | "role">;
const isAdmin = (a: Actor) => a.role === "ADMIN";
const NOT_ADMIN = "You do not have permission to do this.";

export async function approveDay(actor: Actor, dayId: string, now: Date = new Date()): Promise<Result> {
  if (!isAdmin(actor)) return fail(NOT_ADMIN);
  const day = await db.attDay.findUnique({ where: { id: dayId } });
  if (!day) return fail("Day not found.");
  await db.attDay.update({ where: { id: dayId }, data: { reviewStatus: "OK", reviewedById: actor.id, reviewedBy: actor.name, reviewedAt: now, reviewReason: null } });
  await writeAuditEvent(db, { actor, entityType: "AttDay", entityId: dayId, action: "UPDATE", oldValue: { reviewStatus: day.reviewStatus }, newValue: { reviewStatus: "OK" }, reference: "Review: approved" });
  return { ok: true };
}

export async function rejectDay(actor: Actor, dayId: string, reason: string, now: Date = new Date()): Promise<Result> {
  if (!isAdmin(actor)) return fail(NOT_ADMIN);
  const why = typeof reason === "string" ? reason.trim() : "";
  if (why.length < 3) return fail("Enter a reason for rejecting (at least 3 characters).");
  const day = await db.attDay.findUnique({ where: { id: dayId } });
  if (!day) return fail("Day not found.");
  await db.attDay.update({ where: { id: dayId }, data: { reviewStatus: "REJECTED", reviewedById: actor.id, reviewedBy: actor.name, reviewedAt: now, reviewReason: why.slice(0, 300) } });
  await writeAuditEvent(db, { actor, entityType: "AttDay", entityId: dayId, action: "UPDATE", oldValue: { reviewStatus: day.reviewStatus }, newValue: { reviewStatus: "REJECTED", reason: why }, reference: "Review: rejected" });
  return { ok: true };
}

export type ManualInput = { group?: AttGroup; userId: string; /** Site id, or office id for COMPANY. */ siteId: string; dateKey: string; checkIn: string; checkOut: string; reason: string };

/** Admin sets the times of a day (also for a day the supervisor never tapped). A reason is mandatory. */
export async function manualEntry(actor: Actor, input: ManualInput, now: Date = new Date()): Promise<Result> {
  if (!isAdmin(actor)) return fail(NOT_ADMIN);
  const reason = (input.reason ?? "").trim();
  if (reason.length < 3) return fail("Enter a reason for the manual entry (at least 3 characters).");
  if (!isValidDateKey(input.dateKey)) return fail("Date is not valid.");
  if (input.dateKey > istDateKey(now)) return fail("You cannot make an entry for a future date.");
  if (!parseClock(input.checkIn) || !parseClock(input.checkOut)) return fail("Enter the time as HH:MM (for example 09:30).");
  const checkInAt = new Date(`${input.dateKey}T${input.checkIn}:00+05:30`);
  const checkOutAt = new Date(`${input.dateKey}T${input.checkOut}:00+05:30`);
  if (checkOutAt <= checkInAt) return fail("Check out must be after check in.");

  const group: AttGroup = input.group === "COMPANY" ? "COMPANY" : "SITE";
  const company = group === "COMPANY";
  const date = dbDateOf(input.dateKey);
  const [user, assigned, settings, holidayRow, morningOff, old] = await Promise.all([
    db.user.findFirst({ where: { id: input.userId, ...memberWhere(group, true) }, select: { id: true } }),
    company
      ? db.attEmployeeOffice.findUnique({ where: { userId_officeId: { userId: input.userId, officeId: input.siteId } }, select: { userId: true } })
      : db.attSupervisorSite.findUnique({ where: { userId_siteId: { userId: input.userId, siteId: input.siteId } }, select: { userId: true } }),
    db.attSetting.upsert(settingsUpsert(group)),
    db.attHoliday.findUnique({ where: { group_date: { group, date } } }),
    company ? db.attLeave.findFirst({ where: { userId: input.userId, status: "APPROVED", half: "FIRST", fromDate: date }, select: { id: true } }) : null,
    db.attDay.findUnique({ where: { userId_date: { userId: input.userId, date } } }),
  ]);
  if (!user) return fail(wording(group, "Supervisor not found."));
  if (!assigned) return fail(wording(group, "This site is not assigned to this supervisor."));
  if (old && old.group !== group) return fail("This person already has another attendance record on this date.");

  const metrics = computeDay({ checkIn: checkInAt, checkOut: checkOutAt, halfDayMinHours: settings.halfDayMinHours, fullDayMinHours: settings.fullDayMinHours });
  const holiday = isSunday(input.dateKey) || !!holidayRow;
  const data = {
    ...(company ? { officeId: input.siteId } : { siteId: input.siteId }),
    checkInAt,
    checkOutAt,
    status: "MANUAL" as const,
    hoursWorked: metrics.hoursWorked,
    dayType: metrics.dayType,
    late: !morningOff && isLate(checkInAt, settings.shiftStart, settings.lateAfterMinutes),
    holidayWork: holiday,
    reviewStatus: "OK" as const,
    reviewedById: actor.id,
    reviewedBy: actor.name,
    reviewedAt: now,
    reviewReason: `Manual entry: ${reason.slice(0, 280)}`,
    locationBreakup: Prisma.DbNull, // was for the old times; worked out again
  };
  const saved = await db.attDay.upsert({ where: { userId_date: { userId: input.userId, date } }, create: { userId: input.userId, group, date, ...data }, update: data });
  await writeAuditEvent(db, {
    actor, entityType: "AttDay", entityId: saved.id, action: old ? "UPDATE" : "CREATE",
    oldValue: old ? { checkInAt: old.checkInAt?.toISOString() ?? null, checkOutAt: old.checkOutAt?.toISOString() ?? null, status: old.status } : null,
    newValue: { checkIn: input.checkIn, checkOut: input.checkOut, date: input.dateKey, ...(company ? { officeId: input.siteId } : { siteId: input.siteId }) },
    reference: `Manual entry: ${reason.slice(0, 200)}`,
  });
  return { ok: true };
}

/** Frees a person's registered phone: the next phone that does an attendance action becomes the new one. */
export async function resetPhone(actor: Actor, userId: string): Promise<Result> {
  if (!isAdmin(actor)) return fail(NOT_ADMIN);
  const user = await db.user.findFirst({ where: { id: userId, OR: [memberWhere("SITE", true), memberWhere("COMPANY", true)] }, select: { id: true, deviceBoundAt: true } });
  if (!user) return fail("Person not found.");
  await db.user.update({ where: { id: userId }, data: { deviceId: null, deviceBoundAt: null } });
  await writeAuditEvent(db, { actor, entityType: "User", entityId: userId, action: "UPDATE", oldValue: { phoneRegistered: !!user.deviceBoundAt }, newValue: { phoneRegistered: false }, reference: "Attendance: phone reset" });
  return { ok: true };
}

const validDateKey = isValidDateKey;

/** Simple holiday list: work on a holiday (or Sunday) is flagged "Holiday work" and a missing day is not counted absent. */
export async function addHoliday(actor: Actor, dateKey: string, label: string, group: AttGroup = "SITE"): Promise<Result> {
  if (!isAdmin(actor)) return fail(NOT_ADMIN);
  const name = (label ?? "").trim();
  if (!validDateKey(dateKey)) return fail("Date is not valid.");
  if (name.length < 1 || name.length > 60) return fail("Enter a holiday name (up to 60 characters).");
  const date = dbDateOf(dateKey);
  const where = { group_date: { group, date } };
  const old = await db.attHoliday.findUnique({ where });
  await db.attHoliday.upsert({ where, create: { group, date, label: name }, update: { label: name } });
  await writeAuditEvent(db, { actor, entityType: "AttHoliday", entityId: dateKey, action: old ? "UPDATE" : "CREATE", oldValue: old ? { label: old.label } : null, newValue: { label: name, group } });
  return { ok: true };
}

export async function removeHoliday(actor: Actor, dateKey: string, group: AttGroup = "SITE"): Promise<Result> {
  if (!isAdmin(actor)) return fail(NOT_ADMIN);
  if (!validDateKey(dateKey)) return fail("Date is not valid.");
  const where = { group_date: { group, date: dbDateOf(dateKey) } };
  const old = await db.attHoliday.findUnique({ where });
  if (!old) return fail("Holiday not found.");
  await db.attHoliday.delete({ where });
  await writeAuditEvent(db, { actor, entityType: "AttHoliday", entityId: dateKey, action: "DELETE", oldValue: { label: old.label, group } });
  return { ok: true };
}
