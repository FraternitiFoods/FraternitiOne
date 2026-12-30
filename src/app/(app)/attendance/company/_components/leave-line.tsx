import type { ReactNode } from "react";
import type { LeaveItem } from "@/lib/attendance/leave-data";
import { niceDate } from "@/lib/attendance/format";

const STATUS: Record<LeaveItem["status"], [string, string]> = {
  PENDING: ["Waiting", "bg-amber-100 text-amber-800"],
  APPROVED: ["Approved", "bg-emerald-100 text-emerald-800"],
  REJECTED: ["Rejected", "bg-red-100 text-red-800"],
  CANCELLED: ["Cancelled", "bg-muted text-muted-foreground"],
};

/** One leave in a list; `children` = its buttons. */
export function LeaveLine({ leave: l, showName = false, children }: { leave: LeaveItem; showName?: boolean; children?: ReactNode }) {
  const [label, style] = STATUS[l.status];
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
      <div className="min-w-0 text-sm">
        <div className="font-medium">
          {showName ? `${l.name} · ` : ""}{l.what} <span className={`ml-1 rounded-full px-2 py-0.5 text-xs ${style}`}>{label}</span>
        </div>
        <div>{niceDate(l.from)}{l.to !== l.from ? ` to ${niceDate(l.to)}` : ""} · {l.days} working day{l.days === 1 ? "" : "s"}</div>
        <div className="text-xs break-words text-muted-foreground">{l.reason}{l.decidedBy ? ` · by ${l.decidedBy}` : ""}{l.note ? ` · ${l.note}` : ""}</div>
      </div>
      {children}
    </li>
  );
}
