import { z } from "zod";
import { positionLabel } from "./format";
import type { OfferLetterData } from "./types";

/** Always copied on every offer letter email (decided by the owner, 2026-12-13). */
export const FIXED_CC = [
  "manojrai@fraterniti.co.in",
  "keshav@fraterniti.co.in",
  "krishna@fraterniti.co.in",
  "chhotelal@fraterniti.co.in",
] as const;

export const MAX_EXTRA_CC = 5;
export const MAX_PDF_BYTES = 2_000_000;

const emailSchema = z.string().email().max(254);

export type EmailListResult = { ok: true; emails: string[] } | { ok: false; message: string };

/** "a@x.com, b@y.com; c@z.com" -> lowercase, deduped list; any bad address fails the whole list. */
export function parseEmailList(text: string): EmailListResult {
  const parts = text
    .split(/[\s,;]+/)
    .map((p) => p.trim().toLowerCase())
    .filter(Boolean);
  const emails = [...new Set(parts)];
  for (const e of emails) {
    if (!emailSchema.safeParse(e).success) return { ok: false, message: `"${e}" is not a valid email address.` };
  }
  return { ok: true, emails };
}

/** Final To / CC: To is required, extra CC drops anything already in To or the fixed CC. */
export function resolveRecipients(toText: string, extraCcText: string):
  | { ok: true; to: string[]; cc: string[]; extraCc: string[] }
  | { ok: false; message: string } {
  const to = parseEmailList(toText);
  if (!to.ok) return to;
  if (to.emails.length === 0) return { ok: false, message: "Please type the candidate's email address." };
  if (to.emails.length > 1) return { ok: false, message: "Please give only one email address in the To box. Use Extra CC for others." };
  const extra = parseEmailList(extraCcText);
  if (!extra.ok) return extra;
  const fixed: string[] = [...FIXED_CC];
  const extraCc = extra.emails.filter((e) => !to.emails.includes(e) && !fixed.includes(e));
  if (extraCc.length > MAX_EXTRA_CC) return { ok: false, message: `Extra CC can have at most ${MAX_EXTRA_CC} addresses.` };
  return { ok: true, to: to.emails, cc: [...fixed, ...extraCc], extraCc };
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** The fixed email wording; only name, position and city change. */
export function buildOfferEmail(data: Pick<OfferLetterData, "fullName" | "positionType" | "positionName" | "city">) {
  const name = data.fullName.trim();
  const position = positionLabel(data.positionType, data.positionName);
  const outlet = `Tulsi – ${data.city.trim()}`;
  const paragraphs = [
    `Dear ${name},`,
    `Congratulations! We are pleased to offer you the position of ${position} at ${outlet}`,
    "Kindly find your Offer Letter attached for your review and share your acceptance by replying to this email.",
    "After your acceptance, we will proceed with the remaining joining formalities and share further details regarding your joining, accommodation, and reporting.",
    "Congratulations once again, and we wish you a successful journey ahead.",
    "Warm Regards",
  ];
  return {
    subject: `Offer Letter - ${name} | Tulsi - ${data.city.trim()}`.replace(/[\r\n]+/g, " "),
    text: paragraphs.join("\n\n"),
    html: paragraphs.map((p) => `<p>${esc(p)}</p>`).join("\n"),
  };
}

const COMPANY_DOMAIN = "@fraterniti.co.in";

/**
 * Sender for the email. Live: the logged-in person (Resend only sends from our verified domain, so anyone
 * else falls back to the app address). Local/dev: always the app address. Replies go to the person either way.
 */
export function pickFrom(user: { name: string; email: string }, appFrom: string, isProduction: boolean): { from: string; replyTo: string } {
  const email = user.email.trim().toLowerCase();
  const onDomain = email.endsWith(COMPANY_DOMAIN) && emailSchema.safeParse(email).success;
  const safeName = user.name.replace(/[<>",\r\n]/g, "").trim();
  const from = isProduction && onDomain ? (safeName ? `${safeName} <${email}>` : email) : appFrom;
  return { from, replyTo: email };
}
