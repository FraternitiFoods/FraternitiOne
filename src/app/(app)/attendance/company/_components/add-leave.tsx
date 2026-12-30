"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { addLeaveForAction } from "../actions";
import { LeaveForm } from "./leave-form";

/** Admin enters a leave that someone told them about. It is approved at once. */
export function AddLeave({ people }: { people: { id: string; name: string }[] }) {
  const [open, setOpen] = useState(false);
  const [userId, setUserId] = useState("");
  if (!open) return <Button type="button" className="h-9" onClick={() => setOpen(true)}>+ Add leave for someone</Button>;
  return (
    <LeaveForm submit={(v) => addLeaveForAction(userId, v)} submitLabel="Add (approved)" done="Leave added." onDone={() => setOpen(false)} ready={userId !== ""}>
      <label className="block text-xs text-muted-foreground">Employee
        <select value={userId} onChange={(e) => setUserId(e.target.value)} className="mt-0.5 block h-11 w-full rounded-lg border bg-background px-2 text-sm text-foreground" required>
          <option value="">Pick a person</option>
          {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </label>
    </LeaveForm>
  );
}
