"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { writeAuditEvent } from "@/lib/audit";
import { canEditSettings } from "@/lib/permissions";
import { getAppSettings, type TrackSupervisor } from "@/lib/app-settings";

export type ActionState = { error?: string; success?: boolean } | undefined;

const emailSchema = z.string().trim().email("Enter a valid email address.");
const optionalEmail = z.string().trim().transform((v) => v).pipe(z.union([z.literal(""), emailSchema]));

/** "a@x.com, b@y.com" -> ["a@x.com", "b@y.com"], every entry validated. */
function parseEmailList(raw: string): { ok: true; emails: string[] } | { ok: false; error: string } {
  const parts = raw
    .split(/[,;\n]/)
    .map((p) => p.trim())
    .filter(Boolean);
  for (const p of parts) if (!emailSchema.safeParse(p).success) return { ok: false, error: `"${p}" is not a valid email address.` };
  return { ok: true, emails: parts };
}

const BaseSchema = z.object({
  trackDispatcherName: z.string().trim().max(80),
  trackDispatcherEmail: optionalEmail,
  trackFollowUpEmail: optionalEmail,
  trackCc: z.string(),
  emailMode: z.enum(["LOG_ONLY", "LIVE"]),
  trackLinkDays: z.coerce.number().int().min(1, "Links must stay valid for at least 1 day.").max(365),
  siteBrands: z.string(),
});

/**
 * Dispatcher / follow-up / CC / per-site supervisors (the sheet's PO Track
 * Settings tab) + the email switch. Admin only. These are settings stored in
 * the database, never constants in code. LIVE needs RESEND_API_KEY + EMAIL_FROM
 * on the server; until an Admin chooses LIVE every mail is only logged.
 */
export async function updateTrackingSettings(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const user = await requireUser();
  if (!canEditSettings(user)) return { error: "You don't have permission to do this." };

  const parsed = BaseSchema.safeParse(Object.fromEntries(formData.entries()));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  const data = parsed.data;

  const cc = parseEmailList(data.trackCc);
  if (!cc.ok) return { error: cc.error };

  const brands = [...new Set(data.siteBrands.split(/[,\n]/).map((b) => b.trim().toUpperCase()).filter(Boolean))];
  if (brands.length === 0) return { error: "Keep at least one site brand." };
  if (brands.some((b) => !/^[A-Z0-9 ]{1,30}$/.test(b))) return { error: "Brands may only use letters, numbers and spaces." };

  // one supervisor row per site that was on the form
  const siteIds = formData.getAll("supSiteId").map(String);
  const sites = await db.site.findMany({ where: { id: { in: siteIds } }, select: { id: true } });
  const known = new Set(sites.map((s) => s.id));
  const supervisors: TrackSupervisor[] = [];
  for (const siteId of siteIds) {
    if (!known.has(siteId)) continue;
    const name = String(formData.get(`supName_${siteId}`) ?? "").trim().slice(0, 80);
    const emails = parseEmailList(String(formData.get(`supEmails_${siteId}`) ?? ""));
    if (!emails.ok) return { error: emails.error };
    if (name || emails.emails.length) supervisors.push({ siteId, name, emails: emails.emails });
  }

  const before = await getAppSettings();
  const after = {
    trackDispatcherName: data.trackDispatcherName,
    trackDispatcherEmail: data.trackDispatcherEmail,
    trackFollowUpEmail: data.trackFollowUpEmail,
    trackCc: cc.emails,
    trackSupervisors: supervisors,
    emailMode: data.emailMode,
    trackLinkDays: data.trackLinkDays,
    siteBrands: brands,
  };

  await db.$transaction(async (tx) => {
    for (const [key, value] of Object.entries(after)) {
      await tx.appSetting.upsert({ where: { key }, update: { value }, create: { key, value } });
    }
    await writeAuditEvent(tx, {
      actor: user,
      entityType: "AppSetting",
      entityId: "tracking-settings",
      action: "UPDATE",
      // email addresses are deliberately not copied into the audit log, only whether they are set / how many
      oldValue: { emailMode: before.emailMode, trackLinkDays: before.trackLinkDays, siteBrands: before.siteBrands, supervisors: before.trackSupervisors.length },
      newValue: { emailMode: after.emailMode, trackLinkDays: after.trackLinkDays, siteBrands: after.siteBrands, supervisors: supervisors.length },
      reference: "Updated via PO Tracking settings",
    });
  });

  revalidatePath("/site-boq/tracking/settings");
  return { success: true };
}
