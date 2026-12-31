import type { ReactNode } from "react";
import type { DayRow } from "@/lib/attendance/admin-data";
import { breakupLines } from "@/lib/attendance/breakup";
import { wording, type AttGroup } from "@/lib/attendance/groups";

const TYPE_LABEL: Record<string, string> = { FULL: "Full", HALF: "Half", SHORT: "Short", ABSENT: "Absent" };
const REVIEW_STYLE: Record<string, string> = { PENDING: "bg-amber-100 text-amber-800", OK: "bg-emerald-100 text-emerald-800", REJECTED: "bg-red-100 text-red-800" };

/** Selfie thumbnails: a ~4 KB image each, lazy-loaded; a tap opens the full photo in a new tab. */
function Thumbs({ events, place }: { events: DayRow["events"]; place: string }) {
  return (
    <div className="flex gap-1">
      {events.filter((e) => e.hasPhoto).map((e) => (
        <a key={e.id} href={`/api/attendance/photo/${e.id}`} target="_blank" rel="noopener noreferrer" title={`${e.type} ${e.time}${e.distanceM != null ? ` · ${e.distanceM} m from ${place}` : ""}`}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`/api/attendance/photo/${e.id}?size=thumb`} alt={`${e.type} ${e.time}`} loading="lazy" width={36} height={36} className="size-9 rounded border object-cover" />
        </a>
      ))}
    </div>
  );
}

export function DayTable({ rows, showDate = false, actions, group = "SITE" }: { rows: DayRow[]; showDate?: boolean; actions?: (row: DayRow) => ReactNode; group?: AttGroup }) {
  const place = wording(group, "site");
  if (rows.length === 0) return <p className="rounded-xl border bg-card p-4 text-sm text-muted-foreground">No rows.</p>;
  return (
    <div className="overflow-x-auto rounded-xl border bg-card">
      <table className="w-full min-w-[720px] text-sm">
        <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
          <tr>
            {showDate && <th className="px-3 py-2">Date</th>}
            <th className="px-3 py-2">{wording(group, "Supervisor")}</th>
            <th className="px-3 py-2">{wording(group, "Site")}</th>
            <th className="px-3 py-2">Day</th>
            <th className="px-3 py-2">Flags</th>
            <th className="px-3 py-2">Photos</th>
            <th className="px-3 py-2">Review</th>
            {actions && <th className="px-3 py-2" />}
          </tr>
        </thead>
        <tbody className="divide-y align-top">
          {rows.map((r) => (
            <tr key={r.id}>
              {showDate && <td className="px-3 py-2 whitespace-nowrap">{r.dateKey}</td>}
              <td className="px-3 py-2"><div className="font-medium">{r.userName}</div><div className="text-xs text-muted-foreground">{r.mobile}</div></td>
              <td className="px-3 py-2">{r.siteName}</td>
              <td className="px-3 py-2">
                <div className="flex flex-wrap gap-x-2 text-xs">
                  {r.strip.map((s) => <span key={s.label} className={s.state === "bad" ? "font-semibold text-red-700" : s.state === "idle" ? "text-muted-foreground" : ""}>{s.label}</span>)}
                </div>
                <div className="text-xs text-muted-foreground">{r.hoursWorked != null ? `${r.hoursWorked} h · ` : ""}{r.dayType ? TYPE_LABEL[r.dayType] : r.status}{r.late ? " · late" : ""}</div>
                {r.breakup && <div className="mt-1 text-xs text-muted-foreground">{breakupLines(r.breakup).map((l) => <div key={l}>{l}</div>)}</div>}
                {r.tracking && (
                  <div className={`mt-1 text-xs font-medium ${r.tracking.status === "SIGNAL_LOST" ? "text-red-700" : r.tracking.status === "AWAY" ? "text-amber-700" : r.tracking.status === "AT_PLACE" ? "text-blue-700" : "text-emerald-700"}`}>
                    {r.tracking.status === "SIGNAL_LOST"
                      ? `Signal lost · ${r.tracking.placeName ? `last seen at ${r.tracking.placeName} · ` : ""}${r.tracking.ago}`
                      : r.tracking.status === "NO_DATA"
                        ? "Waiting for location"
                        : r.tracking.placeName
                          ? `At ${r.tracking.placeName} · ${r.tracking.ago}`
                          : `${r.tracking.distanceM != null ? `${Math.round(r.tracking.distanceM)} m from ${place}` : "On map"}${r.tracking.status === "AWAY" ? " · away" : ""} · ${r.tracking.ago}`}
                    {(r.tracking.status === "NO_DATA" || r.tracking.status === "SIGNAL_LOST") && r.tracking.phoneNote && <span className="block font-normal text-muted-foreground">{r.tracking.phoneNote}</span>}
                  </div>
                )}
              </td>
              <td className="px-3 py-2">
                <div className="flex flex-wrap gap-1">
                  {r.flags.map((f) => <span key={f} className="rounded-full bg-red-50 px-2 py-0.5 text-xs text-red-800">{wording(group, f)}</span>)}
                </div>
              </td>
              <td className="px-3 py-2"><Thumbs events={r.events} place={place} /></td>
              <td className="px-3 py-2">
                <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${REVIEW_STYLE[r.reviewStatus]}`}>{r.reviewStatus}</span>
                {r.reviewReason && <div className="mt-1 max-w-48 text-xs text-muted-foreground">{r.reviewReason}</div>}
              </td>
              {actions && <td className="px-3 py-2">{actions(r)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
