/** The supervisor Android app marks every request with this word in its user-agent (android-app/capacitor.config.json). */
export const TRACKER_APP_UA = "FraternitiTracker";

/** True when the request comes from the supervisor Android app (shows the simple mobile + password login). */
export function isTrackerAppUserAgent(userAgent: string | null | undefined): boolean {
  return (userAgent ?? "").includes(TRACKER_APP_UA);
}
