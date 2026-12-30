"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cancelMyLeaveAction, decideLeaveAction, removeLeaveAction } from "../actions";
import { useAction } from "./use-action";

export function DecideLeave({ id }: { id: string }) {
  const { pending, run } = useAction();
  const [rejecting, setRejecting] = useState(false);
  const [note, setNote] = useState("");
  if (!rejecting) {
    return (
      <div className="flex gap-2">
        <Button type="button" size="sm" disabled={pending} onClick={() => run(() => decideLeaveAction(id, true, ""), "Leave approved.")}>{pending ? "Saving..." : "Approve"}</Button>
        <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => setRejecting(true)}>Reject</Button>
      </div>
    );
  }
  return (
    <div className="flex flex-wrap gap-2">
      <Input aria-label="Reason for rejecting" value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} placeholder="Reason (required)" className="w-48" />
      <Button type="button" size="sm" variant="destructive" disabled={pending || note.trim().length < 3} onClick={() => run(() => decideLeaveAction(id, false, note), "Leave rejected.")}>{pending ? "Saving..." : "Reject"}</Button>
      <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => setRejecting(false)}>Back</Button>
    </div>
  );
}

/** Two taps, because it can not be undone. */
function Confirm({ label, sure, onYes, pending }: { label: string; sure: string; onYes: () => void; pending: boolean }) {
  const [asking, setAsking] = useState(false);
  if (!asking) return <Button type="button" size="sm" variant="outline" onClick={() => setAsking(true)}>{label}</Button>;
  return (
    <div className="flex gap-2">
      <Button type="button" size="sm" variant="destructive" disabled={pending} onClick={onYes}>{pending ? "Saving..." : sure}</Button>
      <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => setAsking(false)}>No</Button>
    </div>
  );
}

export function RemoveLeave({ id }: { id: string }) {
  const { pending, run } = useAction();
  return <Confirm label="Remove" sure="Yes, remove" pending={pending} onYes={() => run(() => removeLeaveAction(id), "Leave removed.")} />;
}

export function CancelMyLeave({ id }: { id: string }) {
  const { pending, run } = useAction();
  return <Confirm label="Cancel" sure="Yes, cancel it" pending={pending} onYes={() => run(() => cancelMyLeaveAction(id), "Leave cancelled.")} />;
}
