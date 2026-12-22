"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Check, Circle } from "lucide-react";
import { acceptTrackingConsent } from "../actions";
import { isApk, nativeTracker, startTracking, type TrackerInfo, type TrackerPermissions, type TrackerStatus } from "@/lib/attendance/native-tracker";
import { autostartHelp, isOutdated, isStepDone, needsAutostartStep, nextStep, trackerHealthLine, type SetupStepKey } from "@/lib/attendance/tracker-setup";

type Props = {
  /** Live tracking is ON in Settings and this user is a tracked supervisor. */
  tracked: boolean;
  /** Already checked in today and not yet checked out: the service must be running. */
  checkedIn: boolean;
  /** Tells the home screen whether Check In may go ahead. */
  onReady: (ready: boolean) => void;
};

const CONSENT_KEY = "fo_trk_consent";
const AUTOSTART_KEY = "fo_trk_autostart";
/** Status refresh while everything is set up (the banner only needs a rough picture); faster only while setup is incomplete. */
const IDLE_REFRESH_MS = 15_000;
const SETUP_REFRESH_MS = 3_000;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function readFlag(key: string): boolean {
  try {
    return localStorage.getItem(key) === "1";
  } catch {
    return false;
  }
}
function writeFlag(key: string) {
  try {
    localStorage.setItem(key, "1");
  } catch {
    /* private mode: the card just shows again next time */
  }
}

const STEP_LABEL: Record<SetupStepKey, { label: string; hint: string }> = {
  location: { label: "Location ki permission", hint: "Location permission" },
  gps: { label: "Phone ka Location (GPS) ON", hint: "Turn on device location" },
  notifications: { label: "Notification allow", hint: "Allow notifications" },
  battery: { label: "Background mein chalne do", hint: "Allow running in background" },
};

function requestStep(step: SetupStepKey): Promise<unknown> {
  switch (step) {
    case "location":
      return nativeTracker.requestLocation();
    case "gps":
      return nativeTracker.requestLocationSettings();
    case "notifications":
      return nativeTracker.requestNotifications();
    case "battery":
      return nativeTracker.requestBattery();
  }
}

/**
 * Waits for the popup of one step to be answered. Location/notification calls only return after the answer; the GPS and battery
 * calls return at once, so we watch for the supervisor leaving the page and coming back. Gives up (returns false) when the step is
 * still not done after they came back, or when no popup ever took focus away within 8 s, so the screen never hangs.
 */
async function waitForStep(step: SetupStepKey): Promise<boolean> {
  const answered = step === "location" || step === "notifications";
  const startedAt = Date.now();
  const deadline = startedAt + (answered ? 3_000 : 90_000);
  let left = false;
  let backAt = 0;
  const onLeave = () => {
    left = true;
  };
  const onBack = () => {
    if (left && !backAt) backAt = Date.now();
  };
  const onVisibility = () => (document.visibilityState === "hidden" ? onLeave() : onBack());
  window.addEventListener("blur", onLeave);
  window.addEventListener("focus", onBack);
  document.addEventListener("visibilitychange", onVisibility);
  try {
    while (Date.now() < deadline) {
      try {
        const p = await nativeTracker.permissions();
        if (isStepDone(step, p)) return true;
      } catch {
        /* bridge busy: try again */
      }
      if (backAt && Date.now() - backAt > 1_500) return false; // came back from the popup and it is still not done: they said no
      if (!answered && !left && Date.now() - startedAt > 8_000) return false; // the phone showed nothing
      await sleep(500);
    }
    return false;
  } finally {
    window.removeEventListener("blur", onLeave);
    window.removeEventListener("focus", onBack);
    document.removeEventListener("visibilitychange", onVisibility);
  }
}

/**
 * Supervisor-facing part of live tracking, inside the Android app only: a first-open consent, a one-time setup where the system
 * popups come one after another (the supervisor only taps Allow), an extra step on phone brands with their own battery killer, a
 * "Live tracking ON" banner while checked in, and a quiet self-repair if the service stopped.
 */
export function TrackerPanel({ tracked, checkedIn, onReady }: Props) {
  // null while rendering on the server (no window), then true/false in the browser: avoids a hydration mismatch.
  const apk = useSyncExternalStore(
    () => () => undefined,
    () => isApk(),
    () => null,
  );
  const [perms, setPerms] = useState<TrackerPermissions | null>(null);
  const [status, setStatus] = useState<TrackerStatus | null>(null);
  /** When status was last read (the banner's "x min ago" texts are measured against this, not against a clock read during render). */
  const [statusAt, setStatusAt] = useState(0);
  // null = still asking, false = an older app build that does not know this call.
  const [info, setInfo] = useState<TrackerInfo | false | null>(null);
  const [outdated, setOutdated] = useState(false);
  const [consent, setConsent] = useState(() => readFlag(CONSENT_KEY));
  const [autostartDone, setAutostartDone] = useState(() => readFlag(AUTOSTART_KEY));
  const [busy, setBusy] = useState(false);
  const [blocked, setBlocked] = useState<SetupStepKey | null>(null);
  const [tipHidden, setTipHidden] = useState(false);
  const lastSig = useRef("");
  const chainRunning = useRef(false);
  const autoStarted = useRef(false);

  const refresh = useCallback(async () => {
    try {
      const [p, s] = await Promise.all([nativeTracker.permissions(), nativeTracker.status()]);
      // Only re-render when something the screen shows has changed (plus a once-a-minute tick for "x min ago" texts).
      const sig = JSON.stringify([p, s.enabled, s.queued, s.lastFixAt, s.lastSendAt, s.lastError, Math.floor(Date.now() / 60_000)]);
      if (sig === lastSig.current) return;
      lastSig.current = sig;
      setPerms(p);
      setStatus(s);
      setStatusAt(Date.now());
    } catch {
      /* bridge not ready yet; the next tick tries again */
    }
  }, []);

  const coreReady = !!perms && perms.location && perms.gpsOn && perms.notifications && perms.batteryUnrestricted;
  const autostartNeeded = !!info && needsAutostartStep(info.manufacturer);
  const ready = coreReady && (!autostartNeeded || autostartDone);

  // Status polling: slow once everything is set up, only while the page is showing, instant refresh when the supervisor returns from a settings page.
  useEffect(() => {
    if (!tracked || !apk || !consent) return;
    const first = setTimeout(() => void refresh(), 0);
    const t = setInterval(() => document.visibilityState === "visible" && void refresh(), ready ? IDLE_REFRESH_MS : SETUP_REFRESH_MS);
    const onVisible = () => document.visibilityState === "visible" && void refresh();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearTimeout(first);
      clearInterval(t);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [tracked, apk, consent, ready, refresh]);

  // App version + brand (only apps built after 2026-12-22 can answer) and whether a newer app is published. Once per screen open.
  useEffect(() => {
    if (!tracked || !apk) return;
    let cancelled = false;
    void (async () => {
      try {
        const i = await nativeTracker.info();
        if (cancelled) return;
        setInfo(i);
        const r = await fetch("/api/app/version");
        const v = (await r.json()) as { versionCode?: number | null };
        if (!cancelled) setOutdated(isOutdated(i.versionCode, v.versionCode));
      } catch {
        if (!cancelled) setInfo((cur) => (cur === null ? false : cur));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [tracked, apk]);

  useEffect(() => {
    // Not tracked: nothing blocks. Tracked on the web: blocked (the server refuses anyway). Tracked in the app: needs consent + setup.
    onReady(!tracked ? true : apk === null ? false : apk ? consent && ready : false);
  }, [tracked, apk, consent, ready, onReady]);

  // The popups, one after another. Stops at the first "no" and leaves the manual card with a retry button.
  const runChain = useCallback(async () => {
    if (chainRunning.current) return;
    chainRunning.current = true;
    setBusy(true);
    setBlocked(null);
    try {
      for (let i = 0; i < 8; i++) {
        const step = nextStep(await nativeTracker.permissions());
        if (!step) break;
        await requestStep(step);
        if (!(await waitForStep(step))) {
          setBlocked(step);
          break;
        }
      }
    } catch (e) {
      console.error("[tracking] setup failed", e);
    } finally {
      chainRunning.current = false;
      setBusy(false);
      void refresh();
    }
  }, [refresh]);

  // First open after consent: start the chain by itself, once per screen open (no Start button).
  const needsChain = tracked && !!apk && consent && !!perms && !coreReady;
  useEffect(() => {
    if (!needsChain || autoStarted.current) return;
    autoStarted.current = true;
    const t = setTimeout(() => void runChain(), 0);
    return () => {
      clearTimeout(t);
      autoStarted.current = false; // StrictMode / re-mount: allow the next mount to start it
    };
  }, [needsChain, runChain]);

  // Checked in, set up, but the service is not running (phone restarted, Android stopped it): start it again with a fresh token.
  const needsResume = tracked && !!apk && checkedIn && ready && status !== null && !status.enabled;
  useEffect(() => {
    if (!needsResume) return;
    let cancelled = false;
    void (async () => {
      try {
        const r = await fetch("/api/attendance/tracking-token", { method: "POST" });
        const body = (await r.json()) as { ok?: boolean; trackingToken?: string };
        if (!cancelled && r.ok && body.ok && body.trackingToken) {
          await startTracking(body.trackingToken);
          void refresh();
        }
      } catch {
        /* offline: the next refresh retries */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [needsResume, refresh]);

  if (!tracked) return null;

  if (apk === false) {
    return (
      <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-amber-900" role="status">
        <div className="text-lg font-semibold">Ye app se hi chalega</div>
        <div className="text-sm">Live tracking ON hai. Check In ke liye &quot;Fraterniti Tracker&quot; app kholo. Live tracking is ON: please use the Fraterniti Tracker app to check in.</div>
      </div>
    );
  }
  if (apk === null) return null;

  if (!consent) {
    return (
      <div className="rounded-2xl border border-sky-300 bg-sky-50 p-4 text-sky-950" role="status">
        <div className="text-lg font-semibold">Live location tracking</div>
        <p className="mt-1 text-sm">Check In se Check Out tak aapki location record hoti hai, app band hone par bhi, aur Admin ko dikhti hai. Check Out karte hi band ho jati hai.</p>
        <p className="mt-1 text-xs text-sky-900/80">Your location is recorded from Check In until Check Out, even with the app closed, and is visible to Admin. It stops at Check Out.</p>
        <button
          type="button"
          onClick={() => {
            writeFlag(CONSENT_KEY);
            setConsent(true);
            void acceptTrackingConsent();
          }}
          className="mt-4 min-h-14 w-full rounded-2xl bg-sky-700 px-4 text-lg font-semibold text-white"
        >
          Samajh gaya
          <span className="block text-xs font-normal">I understand</span>
        </button>
      </div>
    );
  }

  if (!perms) return null;

  const updateBanner = outdated && (
    <div className="rounded-2xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900" role="status">
      <div className="font-semibold">Naya app version available</div>
      <div className="text-xs">A newer version of the app is available.</div>
      <a href="/app" className="mt-2 inline-block h-9 rounded-lg bg-amber-700 px-3 text-xs font-medium leading-9 text-white">Download karo</a>
    </div>
  );

  if (!coreReady) {
    const steps = (["location", "gps", "notifications", "battery"] as const).map((key) => ({ key, done: isStepDone(key, perms), ...STEP_LABEL[key] }));
    const next = steps.find((s) => !s.done);
    return (
      <>
        {updateBanner}
        <div className="rounded-2xl border border-sky-300 bg-sky-50 p-4 text-sky-950" role="status">
          <div className="text-lg font-semibold">Setup ({steps.filter((s) => s.done).length}/{steps.length})</div>
          <div className="mb-3 text-sm">
            {busy ? "Jo popup aaye uspar Allow dabao. Tap Allow on each popup." : "Sirf ek baar. Popup aaye to Allow dabao. One-time setup: tap Allow on each popup."}
          </div>
          <ul className="space-y-2">
            {steps.map((s) => (
              <li key={s.key} className="flex items-center gap-2 text-base">
                {s.done ? <Check className="size-5 text-emerald-600" /> : <Circle className="size-5 text-muted-foreground" />}
                <span className={s.done ? "text-muted-foreground line-through" : s.key === next?.key ? "font-semibold" : ""}>{s.label}</span>
              </li>
            ))}
          </ul>
          {!busy && next && (
            <div className="mt-4 space-y-2">
              <button type="button" onClick={() => void runChain()} className="min-h-14 w-full rounded-2xl bg-sky-700 px-4 text-lg font-semibold text-white">
                {blocked ? "Dobara try karo" : next.label}
                <span className="block text-xs font-normal">{blocked ? `Try again: ${next.hint}` : next.hint}</span>
              </button>
              {blocked && (
                <button type="button" onClick={() => void nativeTracker.openAppSettings().catch(() => undefined)} className="min-h-12 w-full rounded-2xl border border-sky-700 px-4 text-base font-medium text-sky-900">
                  Phone Settings kholo
                  <span className="block text-xs font-normal">Open phone settings (Permissions)</span>
                </button>
              )}
            </div>
          )}
        </div>
      </>
    );
  }

  if (autostartNeeded && !autostartDone && info) {
    const help = autostartHelp(info.manufacturer);
    return (
      <>
        {updateBanner}
        <div className="rounded-2xl border border-sky-300 bg-sky-50 p-4 text-sky-950" role="status">
          <div className="text-lg font-semibold">Ek step aur: Autostart</div>
          <p className="mt-1 text-sm">Is phone ka apna battery manager app ko band kar deta hai. Neeche wali setting ek baar ON karo, tabhi tracking chalti rahegi.</p>
          <p className="mt-1 text-xs text-sky-900/80">This phone&apos;s own battery manager stops apps in the background. Turn this ON once or tracking will stop.</p>
          <p className="mt-3 rounded-xl bg-white/70 p-3 text-sm">{help.hi}</p>
          <p className="mt-1 text-xs text-sky-900/80">{help.en}</p>
          <div className="mt-4 space-y-2">
            <button type="button" onClick={() => void nativeTracker.openAutostart().catch(() => nativeTracker.openAppSettings().catch(() => undefined))} className="min-h-14 w-full rounded-2xl bg-sky-700 px-4 text-lg font-semibold text-white">
              Settings kholo
              <span className="block text-xs font-normal">Open the settings screen</span>
            </button>
            <button
              type="button"
              onClick={() => {
                writeFlag(AUTOSTART_KEY);
                setAutostartDone(true);
              }}
              className="min-h-12 w-full rounded-2xl border border-sky-700 px-4 text-base font-medium text-sky-900"
            >
              Maine kar liya
              <span className="block text-xs font-normal">I have done it</span>
            </button>
          </div>
        </div>
      </>
    );
  }

  const bgTip = !perms.background && !tipHidden && (
    <div className="rounded-2xl border bg-card p-3 text-sm">
      <div className="font-medium">Recommended: &quot;Allow all the time&quot;</div>
      <div className="text-xs text-muted-foreground">Phone restart ya app band hone ke baad tracking apne aap wapas chalu hoti hai. Settings &gt; Permissions &gt; Location &gt; Allow all the time.</div>
      <div className="mt-2 flex gap-2">
        <button type="button" onClick={() => void nativeTracker.requestBackground().catch(() => undefined).finally(() => void refresh())} className="h-9 rounded-lg bg-primary px-3 text-xs font-medium text-primary-foreground">Open</button>
        <button type="button" onClick={() => setTipHidden(true)} className="h-9 rounded-lg border px-3 text-xs">
          Not now
        </button>
      </div>
    </div>
  );

  if (!checkedIn) {
    return (
      <>
        {updateBanner}
        {bgTip}
      </>
    );
  }
  const on = !!status?.enabled;
  const health = status && on ? trackerHealthLine(status, statusAt) : null;
  return (
    <>
      {updateBanner}
      <div className={`rounded-2xl border p-3 text-sm ${on ? (health?.tone === "warn" ? "border-amber-300 bg-amber-50 text-amber-900" : "border-emerald-300 bg-emerald-50 text-emerald-900") : "border-red-300 bg-red-50 text-red-900"}`} role="status">
        <div className="font-semibold">{on ? "Live tracking ON" : "Live tracking band hai. Chalu ho rahi hai..."}</div>
        {on && health && (
          <div className="text-xs">
            {status?.lastSendAt ? `Last sent ${new Date(status.lastSendAt).toLocaleTimeString()}` : "Waiting for the first location..."}
            <span className="block">{health.hi}</span>
            <span className="block opacity-80">{health.en}</span>
          </div>
        )}
        {on && status?.lastError && <div className="mt-1 text-xs opacity-80">Last error: {status.lastError}</div>}
        {!on && <div className="text-xs">If this stays, check that Location (GPS) and internet are ON.</div>}
      </div>
      {bgTip}
    </>
  );
}
