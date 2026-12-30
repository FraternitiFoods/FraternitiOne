"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import type { LeaveItem } from "@/lib/attendance/leave-data";
import { LEAVE_LABEL, LEAVE_TYPES, type LeaveTotals } from "@/lib/attendance/leave";
import { applyLeaveAction } from "../actions";
import { CancelMyLeave } from "./leave-actions";
import { LeaveForm } from "./leave-form";
import { LeaveLine } from "./leave-line";

/** The employee's own leave: apply, see the decision, cancel while it is still waiting. */
export function MyLeave({ items, totals, year }: { items: LeaveItem[]; totals: LeaveTotals; year: string }) {
  const [applying, setApplying] = useState(false);
  const used = LEAVE_TYPES.filter((t) => totals[t] > 0).map((t) => `${LEAVE_LABEL[t]} ${totals[t]}`);
  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold">My leave</h2>
          <p className="text-xs text-muted-foreground">{used.length > 0 ? `Approved in ${year}: ${used.join(" · ")}` : `No approved leave in ${year}`}</p>
        </div>
        {!applying && <Button type="button" className="h-11 px-5" onClick={() => setApplying(true)}>Apply</Button>}
      </div>
      {applying && <LeaveForm submit={applyLeaveAction} submitLabel="Send request" done="Request sent to Admin." onDone={() => setApplying(false)} />}
      {items.length > 0 && (
        <ul className="divide-y rounded-2xl border bg-card">
          {items.slice(0, 20).map((l) => <LeaveLine key={l.id} leave={l}>{l.status === "PENDING" && <CancelMyLeave id={l.id} />}</LeaveLine>)}
        </ul>
      )}
    </section>
  );
}
