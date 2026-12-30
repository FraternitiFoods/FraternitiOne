import type { PresenceWindow } from "./rules";

/**
 * Presence checks are switched off for now (owner, 2026-12-30): only Check In and Check Out. The stored window times and the
 * code stay, so setting this to true brings back the button, the "missed" flag and the settings.
 */
export const PRESENCE_CHECKS_ENABLED: boolean = false;

/** Reads the `AttSetting.presenceWindows` JSON defensively (client-safe, no DB). */
export function windowsOf(raw: unknown, enabled: boolean = PRESENCE_CHECKS_ENABLED): PresenceWindow[] {
  if (!enabled) return [];
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((w) => {
    if (w && typeof w === "object" && "start" in w && "end" in w && typeof w.start === "string" && typeof w.end === "string") {
      return [{ start: w.start, end: w.end }];
    }
    return [];
  });
}
