import type { AttGroup } from "@prisma/client";

/**
 * The two attendances that share one engine: SITE = site supervisors, COMPANY = office employees. Every row carries its group and
 * every query filters on it, so the two never mix. Pure and client-safe: no DB.
 */
export type { AttGroup };
export const ATT_GROUPS: readonly AttGroup[] = ["SITE", "COMPANY"];

export const isAttGroup = (v: unknown): v is AttGroup => v === "SITE" || v === "COMPANY";

/** Row id in AttSetting. */
export const SETTINGS_ID: Record<AttGroup, string> = { SITE: "default", COMPANY: "company" };

/** Where the group's admin pages live. */
export const GROUP_PATH: Record<AttGroup, string> = { SITE: "/attendance", COMPANY: "/attendance/company" };

/** Values of a brand-new company settings row (same as the INSERT in migration 20261231100000_attendance_company). Every email is OFF until an Admin turns it on. */
export const COMPANY_DEFAULTS = {
  shiftStart: "11:00",
  lateAfterMinutes: 0,
  halfDayMinHours: 4,
  fullDayMinHours: 8,
  liveTrackingEnabled: true,
  summaryEnabled: false,
  remindersEnabled: false,
  checkInReminderHour: 10,
  accountsReportEnabled: false,
  accountsEmails: [] as string[],
};

/** `db.attSetting.upsert` arguments that read a group's settings row, creating it with its defaults the first time. */
export const settingsUpsert = (group: AttGroup) => ({
  where: { id: SETTINGS_ID[group] },
  create: { id: SETTINGS_ID[group], ...(group === "COMPANY" ? COMPANY_DEFAULTS : {}) },
  update: {},
});

/**
 * The shared wording is written for site supervisors; this turns a fixed label into the company version ("Outside site" ->
 * "Outside office"). Only for our own labels, never for names or anything typed by a person.
 */
export function wording(group: AttGroup, text: string): string {
  if (group === "SITE") return text;
  return text
    .replace(/\bOn site\b/g, "At work")
    .replace(/\bon site\b/g, "at work")
    .replace(/\b([Aa]) (site )?supervisor\b/g, (_, a: string) => `${a}n employee`)
    .replace(/\bsite supervisor/g, "employee")
    .replace(/\bSupervisor/g, "Employee")
    .replace(/\bsupervisor/g, "employee")
    .replace(/\ba site\b/g, "an office")
    .replace(/\bSite(s?)\b/g, "Office$1")
    .replace(/\bsite(s?)\b/g, "office$1");
}

type PlacedDay = { siteId: string | null; officeId: string | null };

/** The site id or office id of a day (the DB check makes sure exactly one is set). */
export const placeIdOf = (day: PlacedDay): string => day.siteId ?? day.officeId ?? "";

export const placeNameOf = (day: { site: { name: string } | null; office: { name: string } | null }): string => day.site?.name ?? day.office?.name ?? "";

/** The key used by places.ts: sites by id, offices like every other AttPlace. */
export const placeKeyOf = (day: PlacedDay): string => (day.officeId ? `place:${day.officeId}` : (day.siteId ?? ""));

/** Who belongs to a group right now (Prisma `where` on User). Test people are left out unless asked for, so reports can never show them by mistake. */
export function memberWhere(group: AttGroup, includeTest = false) {
  const real = includeTest ? {} : { isTestSupervisor: false };
  return group === "SITE" ? { role: "SITE_SUPERVISOR" as const, ...real } : { companyAttendance: true, role: { not: "SITE_SUPERVISOR" as const }, ...real };
}

/** Day records of a group (Prisma `where` on AttDay). Someone switched off later keeps their company history. */
export function dayWhere(group: AttGroup, includeTest = false) {
  if (includeTest) return { group };
  return group === "SITE" ? { group, user: memberWhere("SITE") } : { group, user: { isTestSupervisor: false } };
}
