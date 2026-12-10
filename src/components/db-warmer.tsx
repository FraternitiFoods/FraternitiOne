"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

/** Ping again on tab refocus only if the last ping is older than this (the Neon Free compute sleeps after 5 idle min). */
const STALE_AFTER_MS = 4 * 60 * 1000;
let lastPingAt = 0;

function pingDb() {
  lastPingAt = Date.now();
  // Fire-and-forget: wakes a sleeping database while the user is still looking at the page / typing. Result ignored.
  fetch("/api/health", { cache: "no-store", keepalive: true }).catch(() => {});
}

/**
 * Renders nothing. Wakes the database when the site is opened and when a tab becomes visible again after a while,
 * so the first real click rarely meets a cold database. No timers: the DB is never kept awake by an idle tab, which
 * protects the free Neon compute-hours.
 */
export function DbWarmer() {
  const pathname = usePathname();
  const isTulsi = pathname === "/tulsi" || pathname.startsWith("/tulsi/"); // Tulsi uses its own DB; never wake the main one
  useEffect(() => {
    if (isTulsi) return;
    // (the 10 s guard also stops React Strict Mode's dev-only double effect from pinging twice)
    if (Date.now() - lastPingAt > 10_000) pingDb();
    const onVisible = () => {
      if (document.visibilityState === "visible" && Date.now() - lastPingAt > STALE_AFTER_MS) pingDb();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [isTulsi]);

  return null;
}
