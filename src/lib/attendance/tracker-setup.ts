/**
 * Pure rules for the Android app's one-time setup (no browser APIs, no server code: unit-tested).
 * Android never lets an app grant itself a permission, so "automatic" here means: the popups come one after another and the
 * supervisor only taps Allow. These helpers decide the order, who needs the extra brand step, and whether the app is outdated.
 */

export type SetupPerms = { location: boolean; gpsOn: boolean; notifications: boolean; batteryUnrestricted: boolean; background: boolean };
export type SetupStepKey = "location" | "gps" | "notifications" | "battery" | "background";

/**
 * The steps in the order they are asked. Location first: GPS-on and notification popups make no sense without it.
 * "Allow all the time" is last: Android has no popup for it, it opens the phone's own Settings screen, so it comes after the real popups.
 */
export const SETUP_ORDER: SetupStepKey[] = ["location", "gps", "notifications", "battery", "background"];

export function isStepDone(step: SetupStepKey, p: SetupPerms): boolean {
  switch (step) {
    case "location":
      return p.location;
    case "gps":
      return p.gpsOn;
    case "notifications":
      return p.notifications;
    case "battery":
      return p.batteryUnrestricted;
    case "background":
      return p.background;
  }
}

/** First step that is not done yet, or null when all are done. */
export function nextStep(p: SetupPerms, skip: SetupStepKey[] = []): SetupStepKey | null {
  return SETUP_ORDER.find((s) => !isStepDone(s, p) && !skip.includes(s)) ?? null;
}

/**
 * Phone makers whose own battery manager (not Android's) kills background apps unless "Autostart" / "high background power" is allowed.
 * Android's standard battery-exemption popup does not cover that, and an app cannot read or set it: the supervisor has to do it once.
 */
const AGGRESSIVE_BRANDS = ["vivo", "iqoo", "oppo", "realme", "oneplus", "xiaomi", "redmi", "poco", "huawei", "honor"];

export function needsAutostartStep(manufacturer: string | null | undefined): boolean {
  const m = (manufacturer ?? "").trim().toLowerCase();
  return m !== "" && AGGRESSIVE_BRANDS.some((b) => m === b || m.startsWith(b));
}

/** Where the switch lives on that brand, in plain words (the exact menu names change between phone software versions). */
export function autostartHelp(manufacturer: string | null | undefined): { hi: string; en: string } {
  const m = (manufacturer ?? "").trim().toLowerCase();
  if (m.startsWith("vivo") || m.startsWith("iqoo")) {
    return {
      hi: "Settings > Battery > Background power consumption management > Fraterniti Tracker > \"Allow high background power consumption\". Phir i Manager > App manager > Autostart > Fraterniti Tracker ON.",
      en: "Settings > Battery > Background power consumption management > Fraterniti Tracker > Allow. Then i Manager > App manager > Autostart > Fraterniti Tracker ON.",
    };
  }
  if (m.startsWith("oppo") || m.startsWith("realme") || m.startsWith("oneplus")) {
    return {
      hi: "Settings > Battery > Fraterniti Tracker > \"Allow background activity\" ya \"Don't optimise\". Phir Settings > Apps > Auto launch > Fraterniti Tracker ON.",
      en: "Settings > Battery > Fraterniti Tracker > Allow background activity. Then Settings > Apps > Auto launch > Fraterniti Tracker ON.",
    };
  }
  if (m.startsWith("xiaomi") || m.startsWith("redmi") || m.startsWith("poco")) {
    return {
      hi: "Settings > Apps > Manage apps > Fraterniti Tracker > Autostart ON. Phir Battery saver > \"No restrictions\".",
      en: "Settings > Apps > Manage apps > Fraterniti Tracker > Autostart ON. Then Battery saver > No restrictions.",
    };
  }
  return {
    hi: "Settings > Battery > Fraterniti Tracker > background mein chalne do (No restrictions) aur Auto-start / Auto launch ON karo.",
    en: "Settings > Battery > Fraterniti Tracker > allow background (No restrictions) and turn Auto-start ON.",
  };
}

/** The installed app is older than the newest one on the server. Unknown (0 or missing) on either side never nags. */
export function isOutdated(installedCode: number | null | undefined, latestCode: number | null | undefined): boolean {
  if (!installedCode || !latestCode) return false;
  return installedCode < latestCode;
}

/** Plain-language line for the supervisor's banner from what the phone itself knows. */
export function trackerHealthLine(
  s: { lastFixAt: number; lastSendAt: number; queued: number; lastError: string },
  now: number,
): { tone: "ok" | "warn"; hi: string; en: string } {
  const fixAgeMin = s.lastFixAt ? Math.floor((now - s.lastFixAt) / 60_000) : null;
  if (fixAgeMin === null || fixAgeMin >= 3) {
    return {
      tone: "warn",
      hi: fixAgeMin === null ? "GPS signal abhi tak nahi mila. Khuli jagah jao aur phone ka Location ON rakho." : `GPS signal ${fixAgeMin} min se nahi mila. Khuli jagah jao.`,
      en: fixAgeMin === null ? "No GPS signal yet. Go to an open area and keep Location ON." : `No GPS signal for ${fixAgeMin} min. Go to an open area.`,
    };
  }
  if (s.queued > 0) return { tone: "warn", hi: `${s.queued} location internet ka intezaar kar rahi hain.`, en: `${s.queued} points are waiting for internet.` };
  return { tone: "ok", hi: "Sab theek chal raha hai.", en: "All good." };
}
