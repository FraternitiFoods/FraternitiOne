import "server-only";

import { db } from "@/lib/db";
import { getAppSettings } from "@/lib/app-settings";
import { getAppUrl, sendEmail } from "@/lib/email";
import { buildPurchaseOrderPdf } from "@/lib/po-pdf-build";
import { hashToken, newRawToken } from "@/lib/track-token-core";

/**
 * Outgoing PO / tracking mail. Every send goes through `deliverMail`, which
 * honours the `emailMode` setting: LOG_ONLY (the default) writes a
 * NotificationLog row and sends NOTHING; an Admin switches to LIVE in
 * Site BOQ > Tracking settings. A failed send is logged, never thrown into the
 * business action ("failure of email never fails the business action").
 */
export type MailTemplateKey = "po-vendor" | "po-dispatch-reminder" | "po-receiving-reminder" | "po-delay-report";

export async function deliverMail(params: {
  templateKey: MailTemplateKey;
  to: string[];
  cc?: string[];
  subject: string;
  text: string;
  html: string;
  attachments?: { filename: string; content: Buffer }[];
}): Promise<{ status: "LOGGED_ONLY" | "SENT" | "FAILED"; error?: string }> {
  const settings = await getAppSettings();
  const to = params.to.map((e) => e.trim()).filter(Boolean);
  const cc = (params.cc ?? []).map((e) => e.trim()).filter(Boolean);
  if (to.length === 0) return { status: "FAILED", error: "No recipient address is set." };

  const log = (status: string, error?: string) =>
    db.notificationLog.create({ data: { templateKey: params.templateKey, to: to.join(", ").slice(0, 500), status, error: error?.slice(0, 500) ?? null } });

  if (settings.emailMode !== "LIVE") {
    await log("LOGGED_ONLY", `Email mode is LOG_ONLY, nothing sent. Subject: ${params.subject}`);
    return { status: "LOGGED_ONLY" };
  }
  try {
    await sendEmail({ to, cc, subject: params.subject, text: params.text, html: params.html, attachments: params.attachments });
    await log("SENT");
    return { status: "SENT" };
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    await log("FAILED", message);
    return { status: "FAILED", error: message };
  }
}

/** A fresh form link for a PO. Returns the full URL (the raw token is shown/sent once and never stored). */
export async function issueTrackLink(poId: string, kind: "DISPATCH" | "RECEIVING"): Promise<string> {
  const { trackLinkDays } = await getAppSettings();
  const raw = newRawToken();
  await db.poTrackToken.create({
    data: { poId, kind, tokenHash: hashToken(raw), expiresAt: new Date(Date.now() + trackLinkDays * 86_400_000) },
  });
  return `${getAppUrl()}/track/${raw}`;
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/**
 * The sheet's "Vendor ko Email": the PO PDF attached, subject
 * "Purchase Order <no> - <site> (<category>)", to the vendor's email.
 */
export async function emailVendorPo(poId: string): Promise<{ status: "LOGGED_ONLY" | "SENT" | "FAILED"; error?: string }> {
  const built = await buildPurchaseOrderPdf(poId);
  if (!built) return { status: "FAILED", error: "Purchase order not found." };
  const { po, bytes } = built;
  const vendor = po.vendorSnapshot as { name?: string; email?: string | null };
  const site = po.siteSnapshot as { name?: string };
  const company = po.companySnapshot as { name?: string; email?: string | null };
  // The vendor's CURRENT email wins over the snapshot: the PO page tells users to fill in missing vendor details
  // after creating the PO, and the sheet also read the live PO Master. The PDF itself still uses the snapshot.
  const live = await db.vendor.findUnique({ where: { id: po.vendorId }, select: { email: true } });
  const vendorEmail = (live?.email ?? vendor.email ?? "").trim();
  if (!vendorEmail) return { status: "FAILED", error: "The vendor has no email address. Add it on the Vendors page first." };

  const subject = `Purchase Order ${po.poNumber} - ${site.name ?? ""} (${po.category.displayName})`;
  const body = `Dear ${vendor.name ?? "Sir/Madam"},\n\nPlease find attached Purchase Order ${po.poNumber} for ${site.name ?? "our outlet"} (${po.category.displayName}). Kindly confirm receipt and the dispatch date.\n\nRegards,\n${company.name ?? ""}`;
  const result = await deliverMail({
    templateKey: "po-vendor",
    to: [vendorEmail],
    cc: company.email ? [company.email] : [],
    subject,
    text: body,
    html: `<p>${esc(body).replace(/\n/g, "<br>")}</p>`,
    attachments: [{ filename: `${po.poNumber.replace(/[^a-zA-Z0-9_-]/g, "_")}.pdf`, content: Buffer.from(bytes) }],
  });
  if (result.status !== "FAILED") await db.purchaseOrder.update({ where: { id: poId }, data: { vendorMailSentAt: new Date() } });
  return result;
}
