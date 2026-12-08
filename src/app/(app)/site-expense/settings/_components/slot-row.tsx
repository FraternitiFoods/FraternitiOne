"use client";

import { useActionState, useEffect } from "react";
import { toast } from "sonner";
import { updateApproverSlot, type ActionState } from "../actions";
import { SELECT_CLASS } from "./category-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/** One approver slot (handoff D7): label, which user ticks it, on/off. Saves on its own. */
export function SlotRow({
  slot,
  users,
}: {
  slot: { id: string; key: string; label: string; userId: string | null; isActive: boolean };
  users: { id: string; name: string; email: string }[];
}) {
  const [state, action, pending] = useActionState<ActionState, FormData>(
    updateApproverSlot.bind(null, slot.id),
    undefined
  );

  useEffect(() => {
    if (state?.success) toast.success("Approver saved");
  }, [state]);

  return (
    <form action={action} className="flex flex-wrap items-end gap-3 rounded-xl bg-card p-4 ring-1 ring-foreground/10">
      <div className="w-full text-xs font-medium tracking-wide text-muted-foreground uppercase sm:w-20">
        {slot.key.replace("SLOT_", "Slot ")}
      </div>
      <div className="min-w-40 flex-1 space-y-1">
        <label htmlFor={`label-${slot.id}`} className="text-xs text-muted-foreground">
          Label
        </label>
        <Input id={`label-${slot.id}`} name="label" defaultValue={slot.label} required maxLength={40} />
      </div>
      <div className="min-w-52 flex-1 space-y-1">
        <label htmlFor={`user-${slot.id}`} className="text-xs text-muted-foreground">
          Linked user (only they can tick this slot)
        </label>
        <select id={`user-${slot.id}`} name="userId" defaultValue={slot.userId ?? ""} className={SELECT_CLASS}>
          <option value="">— Not linked —</option>
          {users.map((u) => (
            <option key={u.id} value={u.id}>
              {u.name} ({u.email})
            </option>
          ))}
        </select>
      </div>
      <label className="flex h-8 items-center gap-2 text-sm">
        <input type="checkbox" name="isActive" defaultChecked={slot.isActive} />
        Active
      </label>
      <Button type="submit" size="sm" disabled={pending}>
        {pending ? "Saving…" : "Save"}
      </Button>
      {state?.error && (
        <p className="w-full text-sm text-destructive" role="alert">
          {state.error}
        </p>
      )}
    </form>
  );
}
