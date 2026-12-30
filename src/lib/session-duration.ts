import type { Role } from "@prisma/client";

const DAY_MS = 24 * 60 * 60 * 1000;
export const DEFAULT_SESSION_DURATION_MS = 7 * DAY_MS;
/** Site supervisors stay logged in until they sign out. 400 days is the longest a browser/WebView keeps a cookie. */
export const SUPERVISOR_SESSION_DURATION_MS = 400 * DAY_MS;

/** `stayLoggedIn`: a company employee signing in inside the Android app (it only opens their own attendance there). */
export function sessionDurationMs(role?: Role, stayLoggedIn = false): number {
  return role === "SITE_SUPERVISOR" || stayLoggedIn ? SUPERVISOR_SESSION_DURATION_MS : DEFAULT_SESSION_DURATION_MS;
}
