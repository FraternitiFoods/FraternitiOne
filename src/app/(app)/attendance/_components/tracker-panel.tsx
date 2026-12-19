"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { Check, Circle } from "lucide-react";
import { isApk, nativeTracker, startTracking, type TrackerPermissions, type TrackerStatus } from "@/lib/attendance/native-tracker";

type Props = {
  /** Live tracking is ON in Settings and this user is a tracked supervisor. */
  tracked: boolean;
  /** Already checked in today and not yet checked out: the service must be running. */
  checkedIn: boolean;
  /** Tells the home screen whether Check In may go ahead. */
  onReady: (ready: boolean) => void;
};

/**
 * Supervisor-facing part of live tracking, inside the Android app only: a one-time setup (each step is one tap and one system
 * popup, then it disappears), a "Live tracking ON" banner while checked in, and a quiet self-repair if the service stopped.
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
  const [busy, setBusy] = useState(false);
  const [tipHidden, setTipHidden] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const [p, s] = await Promise.all([nativeTracker.permissions(), nativeTracker.status()]);
      setPerms(p);
      setStatus(s);
    } catch {
      /* bridge not ready yet; the next tick tries again */
    }
  }, []);

  useEffect(() => {
    if (!tracked || !apk) return;
    const first = setTimeout(() => void refresh(), 0);
    const t = setInterval(() => void refresh(), 3000);
    const onVisible = () => document.visibilityState === "visible" && void refresh();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearTimeout(first);
      clearInterval(t);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [tracked, apk, refresh]);

  const ready = !!perms && perms.location && perms.gpsOn && perms.notifications && perms.batteryUnrestricted;

  useEffect(() => {
    // Not tracked: nothing blocks. Tracked on the web: blocked (the server refuses anyway). Tracked in the app: needs the setup.
    onReady(!tracked ? true : apk === null ? false : apk ? ready : false);
  }, [tracked, apk, ready, onReady]);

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
        /* offline: the next 3-second tick retries */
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
  if (apk === null || !perms) return null;

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      console.error("[tracking] setup step failed", e);
    } finally {
      setBusy(false);
      void refresh();
    }
  };

  if (!ready) {
    const steps = [
      { done: perms.location, label: "Location ki permission", hint: "Location permission", go: () => nativeTracker.requestLocation() },
      { done: perms.gpsOn, label: "Phone ka Location (GPS) ON", hint: "Turn on device location", go: () => nativeTracker.requestLocationSettings() },
      { done: perms.notifications, label: "Notification allow", hint: "Allow notifications", go: () => nativeTracker.requestNotifications() },
      { done: perms.batteryUnrestricted, label: "Background mein chalne do", hint: "Allow running in background", go: () => nativeTracker.requestBattery() },
    ];
    const next = steps.findIndex((s) => !s.done);
    return (
      <div className="rounded-2xl border border-sky-300 bg-sky-50 p-4 text-sky-950" role="status">
        <div className="text-lg font-semibold">Setup ({steps.filter((s) => s.done).length}/{steps.length})</div>
        <div className="mb-3 text-sm">Sirf ek baar. Har step par ek button dabao aur &quot;Allow&quot; karo. One-time setup: tap the button, then Allow.</div>
        <ul className="space-y-2">
          {steps.map((s, i) => (
            <li key={s.label} className="flex items-center gap-2 text-base">
              {s.done ? <Check className="size-5 text-emerald-600" /> : <Circle className="size-5 text-muted-foreground" />}
              <span className={s.done ? "text-muted-foreground line-through" : i === next ? "font-semibold" : ""}>{s.label}</span>
            </li>
          ))}
        </ul>
        {next >= 0 && (
          <button type="button" disabled={busy} onClick={() => void run(steps[next].go)} className="mt-4 min-h-14 w-full rounded-2xl bg-sky-700 px-4 text-lg font-semibold text-white disabled:opacity-60">
            {steps[next].label}
            <span className="block text-xs font-normal">{steps[next].hint}</span>
          </button>
        )}
      </div>
    );
  }

  const bgTip = !perms.background && !tipHidden && (
    <div className="rounded-2xl border bg-card p-3 text-sm">
      <div className="font-medium">Recommended: &quot;Allow all the time&quot;</div>
      <div className="text-xs text-muted-foreground">Phone restart ya app band hone ke baad tracking apne aap wapas chalu hoti hai. Settings &gt; Permissions &gt; Location &gt; Allow all the time.</div>
      <div className="mt-2 flex gap-2">
        <button type="button" onClick={() => void run(() => nativeTracker.requestBackground())} className="h-9 rounded-lg bg-primary px-3 text-xs font-medium text-primary-foreground">Open</button>
        <button
          type="button"
          onClick={() => setTipHidden(true)}
          className="h-9 rounded-lg border px-3 text-xs"
        >
          Not now
        </button>
      </div>
    </div>
  );

  if (!checkedIn) return bgTip || null;
  const on = !!status?.enabled;
  return (
    <>
      <div className={`rounded-2xl border p-3 text-sm ${on ? "border-emerald-300 bg-emerald-50 text-emerald-900" : "border-red-300 bg-red-50 text-red-900"}`} role="status">
        <div className="font-semibold">{on ? "Live tracking ON" : "Live tracking band hai. Chalu ho rahi hai..."}</div>
        {on && <div className="text-xs">{status?.lastSendAt ? `Last sent ${new Date(status.lastSendAt).toLocaleTimeString()}` : "Waiting for the first location..."}{status?.queued ? ` · ${status.queued} waiting for internet` : ""}</div>}
        {!on && <div className="text-xs">If this stays, check that Location (GPS) and internet are ON.</div>}
      </div>
      {bgTip}
    </>
  );
}
