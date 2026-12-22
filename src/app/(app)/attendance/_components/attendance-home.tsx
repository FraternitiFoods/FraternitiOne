"use client";

import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import { CaptureFlow } from "./capture-flow";
import { TrackerPanel } from "./tracker-panel";
import { WorkersCard, type WorkerRow } from "./workers-card";
import type { Mark } from "@/lib/attendance/workers";

type Props = {
  name: string;
  sites: { id: string; name: string }[];
  defaultSiteId: string;
  action: "CHECK_IN" | "PRESENCE" | "CHECK_OUT" | "DONE";
  /** "12:00 - 13:30" while a presence window is open and not yet done. */
  windowLabel: string | null;
  checkInTime: string | null;
  checkInAtIso: string | null;
  checkOutTime: string | null;
  selfieRequired: boolean;
  /** Live tracking is ON and this is a tracked supervisor: Check In needs the Android app and its one-time setup. */
  tracked: boolean;
  workers: WorkerRow[];
  marks: { today: Record<string, Mark>; yesterday: Record<string, Mark> };
  dates: { today: string; yesterday: string };
};

/** The whole supervisor screen: who/where, today's status, ONE big button. */
export function AttendanceHome({ name, sites, defaultSiteId, action, windowLabel, checkInTime, checkInAtIso, checkOutTime, selfieRequired, tracked, workers, marks, dates }: Props) {
  const router = useRouter();
  const [siteId, setSiteId] = useState(defaultSiteId);
  const [open, setOpen] = useState(false);
  const [trackerReady, setTrackerReady] = useState(!tracked);
  const onTrackerReady = useCallback((ready: boolean) => setTrackerReady(ready), []);
  const blocked = tracked && action === "CHECK_IN" && !trackerReady; // Check Out and Presence are never blocked
  const site = sites.find((s) => s.id === siteId) ?? sites[0];

  const status =
    action === "CHECK_IN" ? ["आज अभी चेक इन नहीं हुआ", "Not checked in yet"]
    : action === "PRESENCE" ? [`चेक इन: ${checkInTime}`, "Checked in."]
    : action === "CHECK_OUT" ? [`चेक इन: ${checkInTime}`, "Checked in. Press Check Out when you leave."]
    : [`चेक इन ${checkInTime} · चेक आउट ${checkOutTime}`, ""];

  return (
    <div className="space-y-5 py-2">
      <div>
        <div className="text-xl font-semibold">नमस्ते, {name}</div>
        <div className="text-sm text-muted-foreground">Namaste</div>
      </div>

      <div className="rounded-2xl border bg-card p-4">
        <div className="text-xs text-muted-foreground">आपकी साइट / Your site</div>
        {sites.length > 1 && action !== "DONE" ? (
          <select value={siteId} onChange={(e) => setSiteId(e.target.value)} className="mt-1 min-h-14 w-full rounded-xl border bg-background px-3 text-lg font-semibold" aria-label="Site">
            {sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        ) : (
          <div className="text-xl font-semibold">{site?.name}</div>
        )}
        <div className="mt-3 text-base font-medium">{status[0]}</div>
        {status[1] && <div className="text-xs text-muted-foreground">{status[1]}</div>}
      </div>

      <TrackerPanel tracked={tracked} checkedIn={action === "PRESENCE" || action === "CHECK_OUT"} onReady={onTrackerReady} />

      {action === "PRESENCE" && (
        <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-amber-900" role="status">
          <div className="text-lg font-semibold">अभी प्रेज़ेंस चेक का समय है ({windowLabel})</div>
          <div className="text-sm">Presence check time is open now. Press the button below.</div>
        </div>
      )}

      {action === "DONE" ? (
        <div className="rounded-2xl bg-emerald-50 p-6 text-center text-emerald-900">
          <div className="text-2xl font-semibold">आज की अटेंडेंस हो गई</div>
          <div className="text-sm">Today&apos;s attendance is done</div>
        </div>
      ) : (
        <button
          type="button"
          disabled={blocked}
          onClick={() => setOpen(true)}
          className={`min-h-28 w-full disabled:opacity-40 rounded-3xl px-6 text-3xl font-bold text-white shadow-lg active:scale-[0.98] ${action === "CHECK_IN" ? "bg-emerald-600" : action === "PRESENCE" ? "bg-sky-600" : "bg-amber-600"}`}
        >
          {action === "CHECK_IN" ? "चेक इन" : action === "PRESENCE" ? "प्रेज़ेंस चेक" : "चेक आउट"}
          <span className="block text-base font-normal">{action === "CHECK_IN" ? "Check In" : action === "PRESENCE" ? "Presence Check" : "Check Out"}</span>
        </button>
      )}

      {site && <WorkersCard key={site.id} siteId={site.id} workers={workers} marks={marks} dates={dates} />}

      {open && site && action !== "DONE" && (
        <CaptureFlow
          type={action}
          siteId={site.id}
          siteName={site.name}
          selfieRequired={selfieRequired}
          checkInAtIso={checkInAtIso}
          tracked={tracked}
          onClose={(done) => {
            setOpen(false);
            if (done) router.refresh();
          }}
        />
      )}
    </div>
  );
}
