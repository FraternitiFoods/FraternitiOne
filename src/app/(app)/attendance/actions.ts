"use server";

import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { hashPassword } from "@/lib/auth";
import { writeAuditEvent } from "@/lib/audit";
import * as adminStore from "@/lib/attendance/admin-store";
import { requireUser } from "@/lib/auth";
import { canUseAttendance, requireAttendanceAdminActor } from "@/lib/attendance/access";
import { parseGeoInput, parseManualGeoInput, parseSettingsInput, parseSupervisorInput } from "@/lib/attendance/input";
import { resolveMapsLink } from "@/lib/attendance/maps-link";
import { sendTestAccountsReport } from "@/lib/attendance/accounts-report";
import { sendTestSummary } from "@/lib/attendance/daily-summary";
import { sendTestReminders } from "@/lib/attendance/reminders";
import { istDateKey } from "@/lib/attendance/rules";
import { supervisorPlaceholderEmail } from "@/lib/attendance/mobile";
import { deleteAttendancePhoto } from "@/lib/attendance/photo-storage";

export type ActionResult = { ok: true } | { ok: false; error: string };

const fail = (error: string): ActionResult => ({ ok: false, error });
const GENERIC = "Something went wrong. Please try again.";

async function guarded(fn: () => Promise<ActionResult>): Promise<ActionResult> {
  try {
    return await fn();
  } catch (e) {
    // Permission errors carry a plain message; anything else is logged server-side and shown generically.
    if (e instanceof Error && (e.message.startsWith("Aapko") || e.message.startsWith("You do not have permission"))) return fail(e.message);
    console.error("[attendance]", e);
    return fail(GENERIC);
  }
}

type GeoData = { siteId: string; lat: number; lng: number; radiusM: number; accuracyM: number | null };

async function persistGeo(admin: Awaited<ReturnType<typeof requireAttendanceAdminActor>>, d: GeoData, source: string): Promise<ActionResult> {
  const site = await db.site.findUnique({ where: { id: d.siteId }, select: { id: true, name: true } });
  if (!site) return fail("Site not found.");
  await db.$transaction(async (tx) => {
    const old = await tx.attSiteGeo.findUnique({ where: { siteId: d.siteId } });
    await tx.attSiteGeo.upsert({
      where: { siteId: d.siteId },
      create: { siteId: d.siteId, lat: d.lat, lng: d.lng, radiusM: d.radiusM, accuracyM: d.accuracyM, setById: admin.id, setByName: admin.name },
      update: { lat: d.lat, lng: d.lng, radiusM: d.radiusM, accuracyM: d.accuracyM, setById: admin.id, setByName: admin.name, setAt: new Date() },
    });
    await writeAuditEvent(tx, {
      actor: admin,
      entityType: "AttSiteGeo",
      entityId: d.siteId,
      action: old ? "UPDATE" : "CREATE",
      oldValue: old ? { lat: old.lat, lng: old.lng, radiusM: old.radiusM } : null,
      newValue: { site: site.name, lat: d.lat, lng: d.lng, radiusM: d.radiusM, accuracyM: d.accuracyM },
      reference: source,
    });
  });
  revalidatePath("/attendance/sites");
  return { ok: true };
}

/** Admin standing on the site: save its GPS point + radius (only when GPS accuracy is <= 50 m). */
export async function saveSiteGeo(raw: unknown): Promise<ActionResult> {
  return guarded(async () => {
    const admin = await requireAttendanceAdminActor();
    const parsed = parseGeoInput(raw);
    if (!parsed.ok) return fail(parsed.error);
    return persistGeo(admin, parsed.data, "Set with Use current location");
  });
}

/** Step 1 of "paste a Google Maps link": turn the text into a point, nothing is saved yet. */
export async function resolveMapsLinkAction(text: string): Promise<{ ok: true; lat: number; lng: number } | { ok: false; error: string }> {
  try {
    await requireAttendanceAdminActor();
    if (typeof text !== "string" || text.length > 2000) return { ok: false, error: "The link is too long." };
    const point = await resolveMapsLink(text);
    return point ? { ok: true, ...point } : { ok: false, error: "Could not read a location from this link. Open the place in Google Maps, use Share > Copy link and paste it here, or type \"22.7196, 75.8577\"." };
  } catch (e) {
    if (e instanceof Error && (e.message.startsWith("Aapko") || e.message.startsWith("You do not have permission"))) return { ok: false, error: e.message };
    console.error("[attendance]", e);
    return { ok: false, error: GENERIC };
  }
}

/** Step 2: Admin confirmed the previewed point. No GPS reading exists, so accuracy stays empty and the audit log says where it came from. */
export async function saveSiteGeoManual(raw: unknown): Promise<ActionResult> {
  return guarded(async () => {
    const admin = await requireAttendanceAdminActor();
    const parsed = parseManualGeoInput(raw);
    if (!parsed.ok) return fail(parsed.error);
    return persistGeo(admin, { ...parsed.data, accuracyM: null }, "Set from pasted Google Maps link / coordinates");
  });
}

export async function saveAttendanceSettings(raw: unknown): Promise<ActionResult> {
  return guarded(async () => {
    const admin = await requireAttendanceAdminActor();
    const parsed = parseSettingsInput(raw);
    if (!parsed.ok) return fail(parsed.error);
    const d = parsed.data;
    await db.$transaction(async (tx) => {
      const old = await tx.attSetting.findUnique({ where: { id: "default" } });
      await tx.attSetting.upsert({ where: { id: "default" }, create: { id: "default", ...d }, update: d });
      await writeAuditEvent(tx, {
        actor: admin,
        entityType: "AttSetting",
        entityId: "default",
        action: "UPDATE",
        oldValue: old ? (JSON.parse(JSON.stringify(old)) as Prisma.InputJsonValue) : null,
        newValue: d as unknown as Prisma.InputJsonValue,
      });
    });
    revalidatePath("/attendance/settings");
    return { ok: true };
  });
}

/** Settings "Send test to me": only ever mails the logged-in Admin, never the saved lists or a supervisor. Records nothing. */
export async function sendAttendanceTestMail(kind: "SUMMARY" | "REMINDERS" | "ACCOUNTS"): Promise<ActionResult> {
  return guarded(async () => {
    const admin = await requireAttendanceAdminActor();
    try {
      if (kind === "SUMMARY") await sendTestSummary(admin.email, istDateKey(new Date()));
      else if (kind === "REMINDERS") await sendTestReminders(admin.email, admin.name);
      else if (kind === "ACCOUNTS") await sendTestAccountsReport(admin.email);
      else return fail(GENERIC);
      return { ok: true };
    } catch (e) {
      console.error("[attendance] test email failed", kind, e);
      return fail("The email could not be sent. Check RESEND_API_KEY / EMAIL_FROM.");
    }
  });
}

/** Admin creates a supervisor: mobile (stored as username) + a password the admin hands over. No email needed. */
export async function createSupervisor(raw: unknown): Promise<ActionResult> {
  return guarded(async () => {
    const admin = await requireAttendanceAdminActor();
    const parsed = parseSupervisorInput(raw);
    if (!parsed.ok) return fail(parsed.error);
    const d = parsed.data;
    const sites = await db.site.findMany({ where: { id: { in: d.siteIds }, isActive: true }, select: { id: true } });
    if (sites.length !== d.siteIds.length) return fail("A site was not found or is inactive. Refresh the page.");
    const passwordHash = await hashPassword(d.password);
    try {
      await db.$transaction(async (tx) => {
        const created = await tx.user.create({
          data: {
            name: d.name,
            email: supervisorPlaceholderEmail(d.mobile),
            username: d.mobile,
            passwordHash,
            role: "SITE_SUPERVISOR",
            isTestSupervisor: d.isTest,
            attSites: { create: d.siteIds.map((siteId) => ({ siteId })) },
          },
        });
        await writeAuditEvent(tx, {
          actor: admin,
          entityType: "User",
          entityId: created.id,
          action: "CREATE",
          newValue: { name: created.name, mobile: d.mobile, role: created.role, siteIds: d.siteIds, isTest: d.isTest },
          reference: "Created via Attendance > Supervisors",
        });
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return fail("A supervisor with this mobile number already exists.");
      throw e;
    }
    revalidatePath("/attendance/supervisors");
    return { ok: true };
  });
}

/** Every supervisor action below only ever touches a SITE_SUPERVISOR row, never another kind of user. */
async function supervisorOrNull(userId: string) {
  return db.user.findFirst({ where: { id: userId, role: "SITE_SUPERVISOR" }, select: { id: true, name: true, isActive: true, isTestSupervisor: true } });
}

export async function setSupervisorSites(userId: string, siteIds: string[]): Promise<ActionResult> {
  return guarded(async () => {
    const admin = await requireAttendanceAdminActor();
    const ids = [...new Set(siteIds)];
    if (ids.length === 0) return fail("Pick at least one site.");
    const sup = await supervisorOrNull(userId);
    if (!sup) return fail("Supervisor not found.");
    const sites = await db.site.findMany({ where: { id: { in: ids }, isActive: true }, select: { id: true } });
    if (sites.length !== ids.length) return fail("A site was not found or is inactive. Refresh the page.");
    await db.$transaction(async (tx) => {
      const before = await tx.attSupervisorSite.findMany({ where: { userId }, select: { siteId: true } });
      await tx.attSupervisorSite.deleteMany({ where: { userId, siteId: { notIn: ids } } });
      await tx.attSupervisorSite.createMany({ data: ids.map((siteId) => ({ userId, siteId })), skipDuplicates: true });
      await writeAuditEvent(tx, {
        actor: admin,
        entityType: "AttSupervisorSite",
        entityId: userId,
        action: "UPDATE",
        oldValue: { siteIds: before.map((b) => b.siteId) },
        newValue: { siteIds: ids },
      });
    });
    revalidatePath("/attendance/supervisors");
    return { ok: true };
  });
}

export async function setSupervisorActive(userId: string, active: boolean): Promise<ActionResult> {
  return guarded(async () => {
    const admin = await requireAttendanceAdminActor();
    const sup = await supervisorOrNull(userId);
    if (!sup) return fail("Supervisor not found.");
    await db.$transaction(async (tx) => {
      await tx.user.update({ where: { id: userId }, data: { isActive: active } });
      // Deactivating must also end any live login right away (history stays).
      if (!active) await tx.session.deleteMany({ where: { userId } });
      await writeAuditEvent(tx, {
        actor: admin,
        entityType: "User",
        entityId: userId,
        action: "UPDATE",
        oldValue: { isActive: sup.isActive },
        newValue: { isActive: active },
        reference: "Attendance > Supervisors",
      });
    });
    revalidatePath("/attendance/supervisors");
    return { ok: true };
  });
}

/** Test supervisors work normally in the app but are left out of the Google Sheet, every email and the exports. */
export async function setSupervisorTest(userId: string, isTest: boolean): Promise<ActionResult> {
  return guarded(async () => {
    const admin = await requireAttendanceAdminActor();
    if (typeof isTest !== "boolean") return fail(GENERIC);
    const sup = await supervisorOrNull(userId);
    if (!sup) return fail("Supervisor not found.");
    await db.$transaction(async (tx) => {
      await tx.user.update({ where: { id: userId }, data: { isTestSupervisor: isTest } });
      await writeAuditEvent(tx, {
        actor: admin,
        entityType: "User",
        entityId: userId,
        action: "UPDATE",
        oldValue: { isTestSupervisor: sup.isTestSupervisor },
        newValue: { isTestSupervisor: isTest },
        reference: "Attendance > Supervisors",
      });
    });
    revalidatePath("/attendance", "layout");
    return { ok: true };
  });
}

/** Permanent delete: the supervisor and all their attendance days/events go (DB cascade); their photos are removed from storage too. */
export async function deleteSupervisor(userId: string): Promise<ActionResult> {
  return guarded(async () => {
    const admin = await requireAttendanceAdminActor();
    const sup = await supervisorOrNull(userId);
    if (!sup) return fail("Supervisor not found.");
    const events = await db.attEvent.findMany({
      where: { day: { userId }, OR: [{ photoKey: { not: null } }, { thumbKey: { not: null } }] },
      select: { photoKey: true, thumbKey: true },
    });
    const keys = events.flatMap((e) => [e.photoKey, e.thumbKey]).filter((k): k is string => !!k);
    let photoFailures = 0;
    for (const key of keys) {
      try {
        await deleteAttendancePhoto(key);
      } catch (e) {
        photoFailures++;
        console.error("[attendance] photo delete failed for removed supervisor", userId, e);
      }
    }
    await db.$transaction(async (tx) => {
      await writeAuditEvent(tx, {
        actor: admin,
        entityType: "User",
        entityId: userId,
        action: "DELETE",
        oldValue: { name: sup.name, role: "SITE_SUPERVISOR" },
        reference: `Deleted via Attendance > Supervisors (${keys.length} photo file(s), ${photoFailures} not removed from storage)`,
      });
      await tx.user.delete({ where: { id: userId } });
    });
    revalidatePath("/attendance", "layout");
    return { ok: true };
  });
}

export async function resetSupervisorPassword(userId: string, password: string): Promise<ActionResult> {
  return guarded(async () => {
    const admin = await requireAttendanceAdminActor();
    if (typeof password !== "string" || password.length < 8) return fail("Password must be at least 8 characters.");
    const sup = await supervisorOrNull(userId);
    if (!sup) return fail("Supervisor not found.");
    const passwordHash = await hashPassword(password);
    await db.$transaction(async (tx) => {
      await tx.user.update({ where: { id: userId }, data: { passwordHash, loginFailedAttempts: 0, loginLockedUntil: null } });
      await tx.session.deleteMany({ where: { userId } });
      await writeAuditEvent(tx, {
        actor: admin,
        entityType: "User",
        entityId: userId,
        action: "UPDATE",
        reference: "Supervisor password reset (value not logged)",
      });
    });
    revalidatePath("/attendance/supervisors");
    return { ok: true };
  });
}

/** First-use consent (docs/attendance-plan.md section 11): the acceptance time is kept in the audit log. */
export async function acceptAttendanceConsent(): Promise<ActionResult> {
  return guarded(async () => {
    const user = await requireUser();
    if (!canUseAttendance(user)) return fail("Aapko ye karne ki permission nahi hai.");
    await writeAuditEvent(db, {
      actor: user,
      entityType: "AttConsent",
      entityId: user.id,
      action: "CREATE",
      newValue: { accepted: "camera+location only at Check In / Presence / Check Out taps" },
    });
    return { ok: true };
  });
}

/** Live-tracking consent (Android app, first open): the acceptance time is kept in the audit log, next to the camera/location consent above. */
export async function acceptTrackingConsent(): Promise<ActionResult> {
  return guarded(async () => {
    const user = await requireUser();
    if (!canUseAttendance(user)) return fail("Aapko ye karne ki permission nahi hai.");
    await writeAuditEvent(db, {
      actor: user,
      entityType: "AttTrackingConsent",
      entityId: user.id,
      action: "CREATE",
      newValue: { accepted: "location recorded from Check In to Check Out, visible to Admin" },
    });
    return { ok: true };
  });
}

// ---- Review, manual entry, phone reset (logic + rules in lib/attendance/admin-store.ts) ----
async function adminRun(fn: (admin: Awaited<ReturnType<typeof requireAttendanceAdminActor>>) => Promise<ActionResult>): Promise<ActionResult> {
  const result = await guarded(async () => fn(await requireAttendanceAdminActor()));
  if (result.ok) revalidatePath("/attendance", "layout");
  return result;
}

export async function approveDayAction(dayId: string): Promise<ActionResult> {
  return adminRun((a) => adminStore.approveDay(a, dayId));
}
export async function rejectDayAction(dayId: string, reason: string): Promise<ActionResult> {
  return adminRun((a) => adminStore.rejectDay(a, dayId, reason));
}
export async function manualEntryAction(input: adminStore.ManualInput): Promise<ActionResult> {
  return adminRun((a) => adminStore.manualEntry(a, input));
}
export async function resetPhoneAction(userId: string): Promise<ActionResult> {
  return adminRun((a) => adminStore.resetPhone(a, userId));
}
export async function addHolidayAction(dateKey: string, label: string): Promise<ActionResult> {
  return adminRun((a) => adminStore.addHoliday(a, dateKey, label));
}
export async function removeHolidayAction(dateKey: string): Promise<ActionResult> {
  return adminRun((a) => adminStore.removeHoliday(a, dateKey));
}
