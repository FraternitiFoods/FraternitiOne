import { z } from "zod";
import { normalizeMobile } from "./mobile";
import { FIRST_MAIL_HOUR, LAST_MAIL_HOUR } from "./mail-schedule";

/** Pure form-input parsers for the Attendance admin pages (docs/attendance-plan.md sections 3, 10). Messages are plain Hinglish. */

export const GEO_MAX_ACCURACY_M = 50;
export const RADIUS_MIN_M = 100;
export const RADIUS_MAX_M = 500;

const num = (v: unknown) => (typeof v === "string" && v.trim() !== "" ? Number(v) : v);

const GeoSchema = z.object({
  siteId: z.string().min(1, "Pick a site."),
  lat: z.preprocess(num, z.number({ message: "Could not get the location. Try again." }).min(-90).max(90)),
  lng: z.preprocess(num, z.number({ message: "Could not get the location. Try again." }).min(-180).max(180)),
  accuracyM: z.preprocess(num, z.number({ message: "Could not get the location accuracy. Try again." }).min(0)),
  radiusM: z.preprocess(
    num,
    z.number({ message: "Enter the radius as a number." }).int().min(RADIUS_MIN_M, `Keep the radius between ${RADIUS_MIN_M} and ${RADIUS_MAX_M} metres.`).max(RADIUS_MAX_M, `Keep the radius between ${RADIUS_MIN_M} and ${RADIUS_MAX_M} metres.`),
  ),
});

export type GeoInput = z.infer<typeof GeoSchema>;

/** A site point is only saved when GPS is good (<= 50 m) and is not the (0,0) "no fix" value. */
export function parseGeoInput(raw: unknown): { ok: true; data: GeoInput } | { ok: false; error: string } {
  const parsed = GeoSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input." };
  const d = parsed.data;
  if (d.lat === 0 && d.lng === 0) return { ok: false, error: "The location is not valid. Try again." };
  if (d.accuracyM > GEO_MAX_ACCURACY_M) {
    return { ok: false, error: `GPS is weak right now (${Math.round(d.accuracyM)} m). Move to an open area and try again (50 m or better is needed).` };
  }
  return { ok: true, data: d };
}

const ManualGeoSchema = GeoSchema.omit({ accuracyM: true });

/** Point typed or pasted by an Admin (Google Maps link): same checks as GPS, minus the accuracy rule (there is no GPS reading). */
export function parseManualGeoInput(raw: unknown): { ok: true; data: Omit<GeoInput, "accuracyM"> } | { ok: false; error: string } {
  const parsed = ManualGeoSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input." };
  if (parsed.data.lat === 0 && parsed.data.lng === 0) return { ok: false, error: "The location is not valid." };
  return { ok: true, data: parsed.data };
}

const HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/;
const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));

const WindowSchema = z.object({
  start: z.string().regex(HHMM, "Enter the time as HH:MM (for example 12:00)."),
  end: z.string().regex(HHMM, "Enter the time as HH:MM (for example 13:30)."),
});

const emailList = z
  .array(z.string().trim().toLowerCase().pipe(z.email("This email address is not valid.")))
  .max(10, "At most 10 email addresses.")
  .transform((list) => [...new Set(list)]);
const mailHour = z.preprocess(num, z.number().int().min(FIRST_MAIL_HOUR, "Pick a mail time from the list.").max(LAST_MAIL_HOUR, "Pick a mail time from the list."));

const SettingsSchema = z.object({
  shiftStart: z.string().regex(HHMM, "Enter shift start as HH:MM (for example 09:30)."),
  lateAfterMinutes: z.preprocess(num, z.number().int().min(0).max(240)),
  halfDayMinHours: z.preprocess(num, z.number().min(0).max(24)),
  fullDayMinHours: z.preprocess(num, z.number().min(0).max(24)),
  radiusDefaultM: z.preprocess(num, z.number().int().min(RADIUS_MIN_M).max(RADIUS_MAX_M)),
  weakGpsAccuracyM: z.preprocess(num, z.number().int().min(10).max(1000)),
  photoRetentionDays: z.preprocess(num, z.number().int().min(7).max(3650)),
  selfieRequired: z.boolean(),
  deviceLock: z.boolean(),
  allowWithoutLocation: z.boolean(),
  adminCanMark: z.boolean(),
  liveTrackingEnabled: z.boolean().default(false),
  presenceWindows: z.array(WindowSchema).max(4),
  summaryEnabled: z.boolean(),
  summaryHour: mailHour,
  summaryEmails: emailList,
  remindersEnabled: z.boolean(),
  checkInReminderHour: mailHour,
  checkOutReminderHour: mailHour,
  accountsReportEnabled: z.boolean(),
  accountsEmails: emailList,
});

export type SettingsInput = z.infer<typeof SettingsSchema>;

export function parseSettingsInput(raw: unknown): { ok: true; data: SettingsInput } | { ok: false; error: string } {
  const parsed = SettingsSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input." };
  const d = parsed.data;
  if (d.halfDayMinHours > d.fullDayMinHours) return { ok: false, error: "Half-day hours cannot be more than full-day hours." };
  if (d.checkInReminderHour >= d.checkOutReminderHour) return { ok: false, error: "The check in reminder must be earlier than the check out reminder." };
  const sorted = [...d.presenceWindows].sort((a, b) => minutes(a.start) - minutes(b.start));
  for (let i = 0; i < sorted.length; i++) {
    if (minutes(sorted[i].start) >= minutes(sorted[i].end)) return { ok: false, error: "A presence window must start before it ends." };
    if (i > 0 && minutes(sorted[i].start) < minutes(sorted[i - 1].end)) return { ok: false, error: "Presence windows cannot overlap." };
  }
  return { ok: true, data: { ...d, presenceWindows: sorted } };
}

const SupervisorSchema = z.object({
  name: z.string().trim().min(1, "Enter a name."),
  mobile: z.string().transform((v, ctx) => {
    const m = normalizeMobile(v);
    if (!m) ctx.addIssue({ code: "custom", message: "The mobile number must be 10 digits and start with 6-9." });
    return m ?? "";
  }),
  password: z.string().min(8, "Password must be at least 8 characters."),
  siteIds: z.array(z.string().min(1)).min(1, "Pick at least one site."),
  isTest: z.boolean().default(false),
});

export type SupervisorInput = z.infer<typeof SupervisorSchema>;

export function parseSupervisorInput(raw: unknown): { ok: true; data: SupervisorInput } | { ok: false; error: string } {
  const parsed = SupervisorSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input." };
  return { ok: true, data: { ...parsed.data, siteIds: [...new Set(parsed.data.siteIds)] } };
}
