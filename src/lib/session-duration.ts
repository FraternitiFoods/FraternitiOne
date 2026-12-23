import type { Role } from "@prisma/client";

const DAY_MS = 24 * 60 * 60 * 1000;
export const DEFAULT_SESSION_DURATION_MS = 7 * DAY_MS;
/** Site supervisors stay logged in until they sign out. 400 days is the longest a browser/WebView keeps a cookie. */
export const SUPERVISOR_SESSION_DURATION_MS = 400 * DAY_MS;

export function sessionDurationMs(role?: Role): number {
  return role === "SITE_SUPERVISOR" ? SUPERVISOR_SESSION_DURATION_MS : DEFAULT_SESSION_DURATION_MS;
}
