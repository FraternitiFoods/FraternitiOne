import { z } from "zod";
import { normalizeMobile } from "./mobile";

/** Pure form-input parsers for the Attendance admin pages (docs/attendance-plan.md sections 3, 10). Messages are plain Hinglish. */

export const GEO_MAX_ACCURACY_M = 50;
export const RADIUS_MIN_M = 100;
export const RADIUS_MAX_M = 500;

const num = (v: unknown) => (typeof v === "string" && v.trim() !== "" ? Number(v) : v);

const GeoSchema = z.object({
  siteId: z.string().min(1, "Site chuno."),
  lat: z.preprocess(num, z.number({ message: "Location nahi mili. Dobara try karo." }).min(-90).max(90)),
  lng: z.preprocess(num, z.number({ message: "Location nahi mili. Dobara try karo." }).min(-180).max(180)),
  accuracyM: z.preprocess(num, z.number({ message: "Location ki accuracy nahi mili. Dobara try karo." }).min(0)),
  radiusM: z.preprocess(
    num,
    z.number({ message: "Radius number mein likho." }).int().min(RADIUS_MIN_M, `Radius ${RADIUS_MIN_M} se ${RADIUS_MAX_M} meter ke beech rakho.`).max(RADIUS_MAX_M, `Radius ${RADIUS_MIN_M} se ${RADIUS_MAX_M} meter ke beech rakho.`),
  ),
});

export type GeoInput = z.infer<typeof GeoSchema>;

/** A site point is only saved when GPS is good (<= 50 m) and is not the (0,0) "no fix" value. */
export function parseGeoInput(raw: unknown): { ok: true; data: GeoInput } | { ok: false; error: string } {
  const parsed = GeoSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Galat input." };
  const d = parsed.data;
  if (d.lat === 0 && d.lng === 0) return { ok: false, error: "Location sahi nahi mili. Dobara try karo." };
  if (d.accuracyM > GEO_MAX_ACCURACY_M) {
    return { ok: false, error: `GPS abhi kamzor hai (${Math.round(d.accuracyM)} m). Khuli jagah jaakar dobara try karo (50 m ya kam chahiye).` };
  }
  return { ok: true, data: d };
}

const ManualGeoSchema = GeoSchema.omit({ accuracyM: true });

/** Point typed or pasted by an Admin (Google Maps link): same checks as GPS, minus the accuracy rule (there is no GPS reading). */
export function parseManualGeoInput(raw: unknown): { ok: true; data: Omit<GeoInput, "accuracyM"> } | { ok: false; error: string } {
  const parsed = ManualGeoSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Galat input." };
  if (parsed.data.lat === 0 && parsed.data.lng === 0) return { ok: false, error: "Location sahi nahi hai." };
  return { ok: true, data: parsed.data };
}

const HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/;
const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));

const WindowSchema = z.object({
  start: z.string().regex(HHMM, "Time HH:MM mein likho (jaise 12:00)."),
  end: z.string().regex(HHMM, "Time HH:MM mein likho (jaise 13:30)."),
});

const SettingsSchema = z.object({
  shiftStart: z.string().regex(HHMM, "Shift start HH:MM mein likho (jaise 09:30)."),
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
  presenceWindows: z.array(WindowSchema).max(4),
  summaryEmails: z
    .array(z.string().trim().toLowerCase().pipe(z.email("Email sahi nahi hai.")))
    .max(10, "Zyada se zyada 10 email.")
    .transform((list) => [...new Set(list)]),
});

export type SettingsInput = z.infer<typeof SettingsSchema>;

export function parseSettingsInput(raw: unknown): { ok: true; data: SettingsInput } | { ok: false; error: string } {
  const parsed = SettingsSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Galat input." };
  const d = parsed.data;
  if (d.halfDayMinHours > d.fullDayMinHours) return { ok: false, error: "Half day ke ghante full day se zyada nahi ho sakte." };
  const sorted = [...d.presenceWindows].sort((a, b) => minutes(a.start) - minutes(b.start));
  for (let i = 0; i < sorted.length; i++) {
    if (minutes(sorted[i].start) >= minutes(sorted[i].end)) return { ok: false, error: "Presence window ka start end se pehle hona chahiye." };
    if (i > 0 && minutes(sorted[i].start) < minutes(sorted[i - 1].end)) return { ok: false, error: "Presence windows aapas mein overlap nahi kar sakti." };
  }
  return { ok: true, data: { ...d, presenceWindows: sorted } };
}

const SupervisorSchema = z.object({
  name: z.string().trim().min(1, "Naam likho."),
  mobile: z.string().transform((v, ctx) => {
    const m = normalizeMobile(v);
    if (!m) ctx.addIssue({ code: "custom", message: "Mobile number 10 digit ka hona chahiye (6-9 se shuru)." });
    return m ?? "";
  }),
  password: z.string().min(8, "Password kam se kam 8 akshar ka rakho."),
  siteIds: z.array(z.string().min(1)).min(1, "Kam se kam ek site chuno."),
});

export type SupervisorInput = z.infer<typeof SupervisorSchema>;

export function parseSupervisorInput(raw: unknown): { ok: true; data: SupervisorInput } | { ok: false; error: string } {
  const parsed = SupervisorSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Galat input." };
  return { ok: true, data: { ...parsed.data, siteIds: [...new Set(parsed.data.siteIds)] } };
}
