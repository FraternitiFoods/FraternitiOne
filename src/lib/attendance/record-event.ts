import { Prisma, type AttSetting, type Role } from "@prisma/client";
import { db } from "@/lib/db";
import { writeAuditEvent } from "@/lib/audit";
import {
  EVENT_FLAGS, computeDay, dbDateOf, evaluateLocation, isLate, isSunday, isTeleport, istDateKey, missedCount, needsReview, openWindow,
} from "./rules";
import { dayKeyOf, findActiveDay, statusesForDay } from "./day-state";

/**
 * Saves one Check In / Check Out (docs/attendance-plan.md section 4). Server-enforced: the server clock decides the
 * time and date, the DB decides who is assigned where, and flags never block (except an unregistered phone and a
 * missing location while "allow without location" is off). No `server-only` import so scripts can call it.
 */

export type RecordInput = {
  userId: string;
  siteId: string;
  type: "CHECK_IN" | "PRESENCE" | "CHECK_OUT";
  idempotencyKey: string;
  now?: Date;
  point: { lat: number; lng: number } | null;
  accuracyM: number | null;
  photoKey: string | null;
  thumbKey?: string | null;
  /** The caller's already-loaded settings row (saves one DB round trip). Read here when not given. */
  settings?: AttSetting;
  photoNotLive: boolean;
  deviceId: string | null;
  userAgent: string | null;
  ip: string | null;
};

export type RecordErrorCode =
  | "NOT_ALLOWED" | "NOT_ASSIGNED" | "DIFFERENT_PHONE" | "NO_DEVICE" | "NO_LOCATION"
  | "ALREADY_CHECKED_IN" | "NOT_CHECKED_IN" | "ALREADY_CHECKED_OUT" | "NO_WINDOW" | "PRESENCE_DONE";

export type RecordResult =
  | { ok: true; duplicate: boolean; eventId: string; dayId: string; serverTime: Date; flags: string[] }
  | { ok: false; code: RecordErrorCode; message: string };

const err = (code: RecordErrorCode, message: string): RecordResult => ({ ok: false, code, message });

const MSG = {
  NOT_ALLOWED: "Aapka account is kaam ke liye nahi hai. Admin se baat karo.",
  NOT_ASSIGNED: "Ye site aapko assign nahi hai. Admin se baat karo.",
  DIFFERENT_PHONE: "Ye aapka registered phone nahi hai. Admin se baat karo.",
  NO_DEVICE: "Phone pehchaan nahi hui. Page band karke dobara kholo.",
  NO_LOCATION: "Location nahi mili. Phone settings mein Location ON karo aur dobara try karo.",
  ALREADY_CHECKED_IN: "Aaj aap check in kar chuke ho.",
  NOT_CHECKED_IN: "Pehle check in karo.",
  ALREADY_CHECKED_OUT: "Aaj ka check out ho chuka hai.",
  NO_WINDOW: "Abhi presence check ka time nahi hai.",
  PRESENCE_DONE: "Ye presence check ho chuka hai.",
} as const;

function sameDayDuplicateOf(existing: { id: string; dayId: string; serverTime: Date; flags: string[] }): RecordResult {
  return { ok: true, duplicate: true, eventId: existing.id, dayId: existing.dayId, serverTime: existing.serverTime, flags: existing.flags };
}

export async function recordAttendanceEvent(input: RecordInput): Promise<RecordResult> {
  const now = input.now ?? new Date();

  // 1. Retry of the same capture: answer with the first result, never create a second event.
  const dup = await db.attEvent.findUnique({
    where: { idempotencyKey: input.idempotencyKey },
    select: { id: true, dayId: true, serverTime: true, flags: true, day: { select: { userId: true } } },
  });
  if (dup) return dup.day.userId === input.userId ? sameDayDuplicateOf(dup) : err("NOT_ALLOWED", MSG.NOT_ALLOWED);

  const [user, settings] = await Promise.all([
    db.user.findUnique({ where: { id: input.userId }, select: { id: true, name: true, email: true, role: true, isActive: true, deviceId: true } }),
    input.settings ?? db.attSetting.upsert({ where: { id: "default" }, create: { id: "default" }, update: {} }),
  ]);
  if (!user || !user.isActive) return err("NOT_ALLOWED", MSG.NOT_ALLOWED);
  const isSupervisor = user.role === "SITE_SUPERVISOR";
  if (!isSupervisor && !(user.role === "ADMIN" && settings.adminCanMark)) return err("NOT_ALLOWED", MSG.NOT_ALLOWED);

  // A presence check always belongs to the site of the day's check in, whatever the phone sent.
  let siteId = input.siteId;
  if (input.type === "PRESENCE") {
    const active = await findActiveDay(user.id, now);
    if (!active || !active.checkInAt || active.checkOutAt) return err("NOT_CHECKED_IN", MSG.NOT_CHECKED_IN);
    siteId = active.siteId;
  }

  // Three independent reads at once (assignment, "same phone used by someone else", site GPS point). The rules below
  // still apply in the same order, so the answers are exactly what they were when these ran one after the other.
  const checkOtherPhone = settings.deviceLock && isSupervisor && !!input.deviceId;
  const [assigned, otherUserOnPhone, geoRow] = await Promise.all([
    isSupervisor
      ? db.attSupervisorSite.findUnique({ where: { userId_siteId: { userId: user.id, siteId } }, select: { siteId: true } })
      : db.site.findFirst({ where: { id: siteId, isActive: true }, select: { id: true } }),
    checkOtherPhone ? db.user.findFirst({ where: { deviceId: input.deviceId, id: { not: user.id } }, select: { id: true } }) : null,
    db.attSiteGeo.findUnique({ where: { siteId } }),
  ]);
  if (!assigned) return err("NOT_ASSIGNED", MSG.NOT_ASSIGNED);

  // 2. Device lock: one phone per supervisor.
  const flags: string[] = [];
  let bindDevice = false;
  if (settings.deviceLock && isSupervisor) {
    if (!input.deviceId) return err("NO_DEVICE", MSG.NO_DEVICE);
    if (!user.deviceId) bindDevice = true;
    else if (user.deviceId !== input.deviceId) {
      await writeAuditEvent(db, {
        actor: { id: user.id, name: user.name, email: user.email, role: user.role as Role },
        entityType: "AttEvent",
        entityId: user.id,
        action: "CREATE",
        newValue: { blocked: true, flag: EVENT_FLAGS.DIFFERENT_PHONE, type: input.type, siteId },
        reference: "Attendance blocked: different phone",
      });
      return err("DIFFERENT_PHONE", MSG.DIFFERENT_PHONE);
    }
    if (otherUserOnPhone) flags.push(EVENT_FLAGS.OTHER_USER_PHONE);
  }

  // 3. Location (never fake coordinates).
  if (!input.point && !settings.allowWithoutLocation) return err("NO_LOCATION", MSG.NO_LOCATION);
  const geo = evaluateLocation({
    site: geoRow ? { lat: geoRow.lat, lng: geoRow.lng, radiusM: geoRow.radiusM } : null,
    point: input.point,
    accuracyM: input.accuracyM,
    weakGpsAccuracyM: settings.weakGpsAccuracyM,
  });
  flags.push(...geo.flags);
  if (input.photoNotLive) flags.push(EVENT_FLAGS.PHOTO_NOT_LIVE);

  const todayKey = istDateKey(now);

  try {
    return await db.$transaction(async (tx): Promise<RecordResult> => {
      let day = await tx.attDay.findUnique({ where: { userId_date: { userId: user.id, date: dbDateOf(todayKey) } } });
      let windowIndex: number | null = null;

      if (input.type === "CHECK_IN") {
        if (day) return err("ALREADY_CHECKED_IN", MSG.ALREADY_CHECKED_IN);
        const holiday = isSunday(todayKey) || !!(await tx.attHoliday.findUnique({ where: { date: dbDateOf(todayKey) } }));
        if (holiday) flags.push(EVENT_FLAGS.HOLIDAY_WORK);
        day = await tx.attDay.create({
          data: {
            userId: user.id,
            siteId,
            date: dbDateOf(todayKey),
            checkInAt: now,
            status: "OPEN",
            late: isLate(now, settings.shiftStart, settings.lateAfterMinutes),
            holidayWork: holiday,
            reviewStatus: needsReview(flags) ? "PENDING" : "OK",
          },
        });
      } else if (input.type === "PRESENCE") {
        const found = await tx.attDay.findUnique({ where: { id: (await findActiveDay(user.id, now))?.id ?? "" } });
        if (!found || !found.checkInAt || found.checkOutAt) return err("NOT_CHECKED_IN", MSG.NOT_CHECKED_IN);
        day = found;
        const { statuses } = await statusesForDay(day, settings.presenceWindows, now);
        const open = openWindow(statuses);
        if (!open) {
          const doneNow = statuses.some((w) => w.state === "DONE" && now >= new Date(`${dayKeyOf(day!)}T${w.start}:00+05:30`) && now < new Date(`${dayKeyOf(day!)}T${w.end}:00+05:30`));
          return doneNow ? err("PRESENCE_DONE", MSG.PRESENCE_DONE) : err("NO_WINDOW", MSG.NO_WINDOW);
        }
        windowIndex = open.index;
      } else {
        // Check out: today's open day, else an earlier day that was never closed (flagged late).
        if (day && day.checkOutAt) return err("ALREADY_CHECKED_OUT", MSG.ALREADY_CHECKED_OUT);
        if (!day || !day.checkInAt) {
          day = await tx.attDay.findFirst({ where: { userId: user.id, status: "OPEN", checkOutAt: null, date: { lt: dbDateOf(todayKey) } }, orderBy: { date: "desc" } });
          if (!day) return err("NOT_CHECKED_IN", MSG.NOT_CHECKED_IN);
          flags.push(EVENT_FLAGS.LATE_CHECKOUT);
        }
        if (day.siteId !== siteId) flags.push(EVENT_FLAGS.CHECKOUT_OTHER_SITE);
        // Windows that fully passed while checked in, with no presence check, make the day a review item.
        const { statuses } = await statusesForDay({ ...day, checkOutAt: now }, settings.presenceWindows, now);
        if (missedCount(statuses) > 0) flags.push(EVENT_FLAGS.MISSED_PRESENCE);
      }

      // Teleport check against the previous event of the same day.
      const last = await tx.attEvent.findFirst({ where: { dayId: day.id, lat: { not: null }, lng: { not: null } }, orderBy: { serverTime: "desc" } });
      if (input.point && last?.lat != null && last.lng != null && isTeleport({ lat: last.lat, lng: last.lng, at: last.serverTime }, { ...input.point, at: now })) {
        flags.push(EVENT_FLAGS.TELEPORT);
      }

      const event = await tx.attEvent.create({
        data: {
          dayId: day.id,
          type: input.type,
          idempotencyKey: input.idempotencyKey,
          serverTime: now,
          lat: input.point?.lat ?? null,
          lng: input.point?.lng ?? null,
          accuracyM: input.accuracyM,
          distanceFromSiteM: geo.distanceM,
          siteId,
          photoKey: input.photoKey,
          thumbKey: input.thumbKey ?? null,
          deviceId: input.deviceId,
          userAgent: input.userAgent?.slice(0, 300) ?? null,
          ip: input.ip,
          flags,
          windowIndex,
        },
      });

      if (input.type === "CHECK_OUT") {
        const closed = await tx.attDay.updateMany({ where: { id: day.id, checkOutAt: null }, data: { checkOutAt: now } });
        if (closed.count === 0) throw new RaceLost("ALREADY_CHECKED_OUT");
        const all = await tx.attEvent.findMany({ where: { dayId: day.id }, select: { flags: true } });
        const dayFlags = all.flatMap((e) => e.flags);
        const metrics = computeDay({ checkIn: day.checkInAt!, checkOut: now, halfDayMinHours: settings.halfDayMinHours, fullDayMinHours: settings.fullDayMinHours });
        await tx.attDay.update({
          where: { id: day.id },
          data: {
            status: "COMPLETE",
            hoursWorked: metrics.hoursWorked,
            dayType: metrics.dayType,
            // An Admin's earlier decision on this day is never overwritten by a later tap.
            ...(day.reviewedAt ? {} : { reviewStatus: needsReview(dayFlags) ? "PENDING" : "OK" }),
          },
        });
      }

      if (input.type === "PRESENCE" && !day.reviewedAt) {
        const all = await tx.attEvent.findMany({ where: { dayId: day.id }, select: { flags: true } });
        if (needsReview(all.flatMap((e) => e.flags))) await tx.attDay.update({ where: { id: day.id }, data: { reviewStatus: "PENDING" } });
      }

      if (bindDevice && input.deviceId) await tx.user.update({ where: { id: user.id }, data: { deviceId: input.deviceId, deviceBoundAt: now } });

      return { ok: true, duplicate: false, eventId: event.id, dayId: day.id, serverTime: event.serverTime, flags };
    });
  } catch (e) {
    if (e instanceof RaceLost) return err("ALREADY_CHECKED_OUT", MSG.ALREADY_CHECKED_OUT);
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      const target = String(e.meta?.target ?? "");
      if (target.includes("idempotencyKey")) {
        const again = await db.attEvent.findUnique({ where: { idempotencyKey: input.idempotencyKey }, select: { id: true, dayId: true, serverTime: true, flags: true } });
        if (again) return sameDayDuplicateOf(again);
      }
      return err("ALREADY_CHECKED_IN", MSG.ALREADY_CHECKED_IN);
    }
    throw e;
  }
}

class RaceLost extends Error {
  constructor(public code: RecordErrorCode) {
    super(code);
  }
}
