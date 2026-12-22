/**
 * Browser-side door to the Android app's native tracker ("Tracker" plugin, android-app/). Outside the app every call is a no-op:
 * `isApk()` is false. The page cannot import @capacitor/core (the app loads the live site), so it talks to the bridge Android
 * injects into the page (`window.Capacitor.nativePromise`).
 */

export type TrackerPermissions = { location: boolean; background: boolean; notifications: boolean; gpsOn: boolean; batteryUnrestricted: boolean };
/** Only apps built after 2026-12-22 have these; an older installed app rejects the call, which the page treats as "not available". */
export type TrackerInfo = { versionName: string; versionCode: number; manufacturer: string; sdk: number };
export type TrackerStatus = { enabled: boolean; sent: number; failed: number; queued: number; lastFixAt: number; lastSendAt: number; lastError: string };

type Bridge = { nativePromise?: (plugin: string, method: string, options?: object) => Promise<unknown> };

const bridge = (): Bridge | undefined => (typeof window === "undefined" ? undefined : (window as unknown as { Capacitor?: Bridge }).Capacitor);

/** True only inside the Fraterniti Tracker Android app (its User-Agent carries the marker set in capacitor.config.json). */
export function isApk(): boolean {
  return typeof navigator !== "undefined" && navigator.userAgent.includes("FraternitiTracker") && typeof bridge()?.nativePromise === "function";
}

function call<T>(method: string, options: object = {}): Promise<T> {
  const fn = bridge()?.nativePromise;
  if (!fn) return Promise.reject(new Error("Not running inside the app"));
  return fn("Tracker", method, options) as Promise<T>;
}

export const nativeTracker = {
  permissions: () => call<TrackerPermissions>("permissions"),
  status: () => call<TrackerStatus>("status"),
  requestLocation: () => call<TrackerPermissions>("requestLocation"),
  requestLocationSettings: () => call<void>("requestLocationSettings"),
  requestNotifications: () => call<TrackerPermissions>("requestNotifications"),
  requestBattery: () => call<void>("requestBatteryExemption"),
  requestBackground: () => call<TrackerPermissions>("requestBackground"),
  openAppSettings: () => call<void>("openAppSettings"),
  info: () => call<TrackerInfo>("info"),
  openAutostart: () => call<void>("openAutostart"),
  start: (token: string) => call<void>("start", { url: window.location.origin, path: "/api/attendance/ping", token }),
  stop: () => call<void>("stop"),
};

/** Starts the background service after a successful Check In. Never throws: a failure only means "no tracking", shown by the banner. */
export async function startTracking(token: string): Promise<void> {
  if (!isApk()) return;
  try {
    await nativeTracker.start(token);
  } catch (e) {
    console.error("[tracking] start failed", e);
  }
}

export async function stopTracking(): Promise<void> {
  if (!isApk()) return;
  try {
    await nativeTracker.stop();
  } catch (e) {
    console.error("[tracking] stop failed", e);
  }
}
