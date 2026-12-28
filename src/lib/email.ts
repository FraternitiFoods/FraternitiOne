import "server-only";

import { Resend } from "resend";

function getClient(): Resend {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    throw new Error("RESEND_API_KEY is not set — see .env.example.");
  }
  return new Resend(apiKey);
}

function getFrom(): string {
  const from = process.env.EMAIL_FROM;
  if (!from) {
    throw new Error("EMAIL_FROM is not set — see .env.example.");
  }
  return from;
}

export function getAppUrl(): string {
  if (process.env.APP_URL) return process.env.APP_URL;
  // Vercel sets this per-deployment (prod and previews alike) but without a
  // scheme, so preview links still resolve to the deployment they were sent
  // from even when APP_URL isn't configured for that environment.
  if (process.env.VERCEL_URL) return `https://${process.env.VERCEL_URL}`;
  return "http://localhost:3000";
}

/**
 * One email covers both cases (plan.md build log, 2026-09-18): an admin
 * creating a new user (`purpose: "INVITE"`) or an existing user asking for
 * "Forgot password" (`purpose: "RESET"`) — same link shape, different copy.
 */
export async function sendPasswordSetupEmail(params: {
  to: string;
  name: string;
  token: string;
  purpose: "INVITE" | "RESET";
}): Promise<void> {
  const url = `${getAppUrl()}/reset-password/${params.token}`;
  const isInvite = params.purpose === "INVITE";

  const subject = isInvite
    ? "You've been added to Fraterniti One — set your password"
    : "Reset your Fraterniti One password";

  const intro = isInvite
    ? `An admin created a Fraterniti One account for you (${params.to}). Set a password to get started:`
    : "We received a request to reset your Fraterniti One password. Click below to choose a new one:";

  const expiryNote = isInvite
    ? "This link expires in 7 days."
    : "This link expires in 1 hour. If you didn't request this, you can ignore this email.";

  const { error } = await getClient().emails.send({
    from: getFrom(),
    to: params.to,
    subject,
    text: `Hi ${params.name},\n\n${intro}\n\n${url}\n\n${expiryNote}`,
    html: `
      <p>Hi ${params.name},</p>
      <p>${intro}</p>
      <p><a href="${url}">${url}</a></p>
      <p style="color:#666;font-size:13px;">${expiryNote}</p>
    `,
  });

  // The Resend SDK resolves normally even on API-level failures (bad key,
  // unverified domain, etc.) — it never rejects the promise. Without this
  // check, callers' try/catch never fires and a failed send looks identical
  // to a successful one.
  if (error) {
    throw new Error(`Resend failed to send (${error.name}): ${error.message}`);
  }
}

/**
 * Generic send used by the PO / tracking mails (po-mail.ts decides whether to
 * really send or only log, per the `emailMode` setting). Throws on any
 * Resend failure so the caller can record it.
 */
export async function sendEmail(params: {
  to: string[];
  cc?: string[];
  bcc?: string[];
  subject: string;
  text: string;
  html: string;
  attachments?: { filename: string; content: Buffer }[];
  /** Overrides EMAIL_FROM (offer letters send as the logged-in HR person). */
  from?: string;
  replyTo?: string;
  /** Same key within 24 h = Resend sends it only once, so a retried job never mails someone twice. */
  idempotencyKey?: string;
}): Promise<void> {
  const { error } = await getClient().emails.send({
    from: params.from ?? getFrom(),
    replyTo: params.replyTo,
    to: params.to,
    cc: params.cc && params.cc.length ? params.cc : undefined,
    bcc: params.bcc && params.bcc.length ? params.bcc : undefined,
    subject: params.subject,
    text: params.text,
    html: params.html,
    attachments: params.attachments,
  }, params.idempotencyKey ? { idempotencyKey: params.idempotencyKey } : undefined);
  // This key was already used for an accepted mail whose content has changed since: it was sent, so this is not a failure.
  if (params.idempotencyKey && error?.name === "invalid_idempotent_request") return;
  if (error) {
    throw new Error(`Resend failed to send (${error.name}): ${error.message}`);
  }
}
