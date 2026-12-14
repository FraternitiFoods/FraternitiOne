import "server-only";

import { timingSafeEqual } from "node:crypto";

/**
 * Shared secret for the Google Forms script (header x-site-expense-secret). The value lives only in the
 * SITE_EXPENSE_FORM_SECRET env var and in the script's Script Properties, never in code. Unset = the
 * endpoints refuse to run (like the cron route).
 */
export function checkFormSecret(header: string | null): "ok" | "bad" | "not-configured" {
  const expected = process.env.SITE_EXPENSE_FORM_SECRET;
  if (!expected || expected.length < 16) return "not-configured";
  if (!header) return "bad";
  const a = Buffer.from(header);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b) ? "ok" : "bad";
}
