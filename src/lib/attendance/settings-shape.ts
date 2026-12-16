import type { PresenceWindow } from "./rules";

/** Reads the `AttSetting.presenceWindows` JSON defensively (client-safe, no DB). */
export function windowsOf(raw: unknown): PresenceWindow[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((w) => {
    if (w && typeof w === "object" && "start" in w && "end" in w && typeof w.start === "string" && typeof w.end === "string") {
      return [{ start: w.start, end: w.end }];
    }
    return [];
  });
}
