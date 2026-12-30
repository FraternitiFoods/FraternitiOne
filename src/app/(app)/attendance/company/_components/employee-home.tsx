"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { MapPin } from "lucide-react";
import { CaptureFlow } from "../../_components/capture-flow";
import { TrackerPanel } from "../../_components/tracker-panel";

type Props = {
  offices: { id: string; name: string }[];
  defaultOfficeId: string;
  action: "CHECK_IN" | "CHECK_OUT" | "DONE";
  checkInTime: string | null;
  checkInAtIso: string | null;
  checkOutTime: string | null;
  /** "Casual leave" when today is an approved leave; checking in is still possible. */
  leaveToday: string | null;
  selfieRequired: boolean;
  /** Live tracking is ON: Check In needs the Android app and its one-time setup. */
  tracked: boolean;
};

/** Office, today's status and one round button. */
export function EmployeeHome({ offices, defaultOfficeId, action, checkInTime, checkInAtIso, checkOutTime, leaveToday, selfieRequired, tracked }: Props) {
  const router = useRouter();
  const [officeId, setOfficeId] = useState(defaultOfficeId);
  const [open, setOpen] = useState(false);
  const [trackerReady, setTrackerReady] = useState(!tracked);
  const blocked = tracked && action === "CHECK_IN" && !trackerReady; // Check Out is never blocked
  const office = offices.find((o) => o.id === officeId) ?? offices[0];

  return (
    <>
      {offices.length > 1 && action === "CHECK_IN" ? (
        <label className="block text-xs text-muted-foreground">Office
          <select value={office.id} onChange={(e) => setOfficeId(e.target.value)} className="mt-1 block min-h-12 w-full rounded-xl border bg-card px-3 text-base font-medium text-foreground">
            {offices.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
          </select>
        </label>
      ) : (
        <div className="flex items-center gap-2 text-base font-medium"><MapPin className="size-5 text-primary" /> {office.name}</div>
      )}
      {leaveToday && action === "CHECK_IN" && <div className="rounded-2xl bg-violet-50 p-3 text-sm text-violet-900" role="status">Today: {leaveToday} (approved).</div>}

      <TrackerPanel tracked={tracked} checkedIn={action === "CHECK_OUT"} onReady={setTrackerReady} group="COMPANY" />

      <div className="flex flex-col items-center gap-4 rounded-3xl bg-teal-50 px-4 py-8 text-center text-teal-950">
        {action === "DONE" ? (
          <>
            <div className="text-2xl font-semibold">Done for today</div>
            <div className="text-base">In {checkInTime} · Out {checkOutTime}</div>
          </>
        ) : (
          <>
            <button
              type="button"
              disabled={blocked}
              onClick={() => setOpen(true)}
              className={`size-52 rounded-full text-2xl font-bold tracking-wide text-white shadow-xl ring-8 transition-transform active:scale-95 disabled:opacity-40 ${action === "CHECK_IN" ? "bg-teal-700 ring-teal-700/15" : "bg-amber-600 ring-amber-600/15"}`}
            >
              {action === "CHECK_IN" ? "CHECK IN" : "CHECK OUT"}
            </button>
            <div className="text-base">{action === "CHECK_IN" ? "Not checked in yet" : `Checked in at ${checkInTime}`}</div>
          </>
        )}
      </div>

      {open && action !== "DONE" && (
        <CaptureFlow
          type={action}
          siteId={office.id}
          siteName={office.name}
          selfieRequired={selfieRequired}
          checkInAtIso={checkInAtIso}
          tracked={tracked}
          group="COMPANY"
          onClose={(done) => {
            setOpen(false);
            if (done) router.refresh();
          }}
        />
      )}
    </>
  );
}
