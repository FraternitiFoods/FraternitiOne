"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { AttGroup } from "@/lib/attendance/groups";
import { approveDayAction, manualEntryAction, rejectDayAction } from "../actions";

type Props = { dayId: string; userId: string; siteId: string; dateKey: string; group?: AttGroup };

/** Approve / Reject (reason needed) / Manual entry (times + reason needed). All three are audit-logged on the server. */
export function ReviewActions({ dayId, userId, siteId, dateKey, group = "SITE" }: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [mode, setMode] = useState<"none" | "reject" | "manual">("none");
  const [reason, setReason] = useState("");
  const [checkIn, setCheckIn] = useState(group === "COMPANY" ? "10:00" : "09:30");
  const [checkOut, setCheckOut] = useState(group === "COMPANY" ? "19:00" : "18:00");

  function run(fn: () => Promise<{ ok: true } | { ok: false; error: string }>, ok: string) {
    startTransition(async () => {
      const r = await fn();
      if (!r.ok) return void toast.error(r.error);
      toast.success(ok);
      setMode("none");
      setReason("");
      router.refresh();
    });
  }

  return (
    <div className="min-w-44 space-y-2">
      <div className="flex flex-wrap gap-1">
        <Button type="button" size="sm" disabled={pending} onClick={() => run(() => approveDayAction(dayId), "Approved.")}>Approve</Button>
        <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => setMode(mode === "reject" ? "none" : "reject")}>Reject</Button>
        <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => setMode(mode === "manual" ? "none" : "manual")}>Manual</Button>
      </div>
      {mode !== "none" && (
        <div className="space-y-2 rounded-lg bg-muted/50 p-2">
          {mode === "manual" && (
            <div className="flex items-center gap-1">
              <Input aria-label="Check in" value={checkIn} onChange={(e) => setCheckIn(e.target.value)} className="w-20" placeholder="09:30" />
              <span>-</span>
              <Input aria-label="Check out" value={checkOut} onChange={(e) => setCheckOut(e.target.value)} className="w-20" placeholder="18:00" />
            </div>
          )}
          <Input aria-label="Reason" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason (required)" />
          <Button
            type="button"
            size="sm"
            disabled={pending || reason.trim().length < 3}
            onClick={() => (mode === "reject"
              ? run(() => rejectDayAction(dayId, reason), "Rejected.")
              : run(() => manualEntryAction({ group, userId, siteId, dateKey, checkIn, checkOut, reason }), "Manual entry saved."))}
          >
            {mode === "reject" ? "Reject" : "Save manual entry"}
          </Button>
        </div>
      )}
    </div>
  );
}
