"use client";

import { useActionState } from "react";
import {
  addDispatch,
  addReceiving,
  emailPoToVendor,
  generateFormLink,
  updateExpectedDates,
  type ActionState,
} from "../actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const selectClass = "h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm";

function Feedback({ state }: { state: ActionState }) {
  if (state?.error)
    return (
      <p className="text-sm text-destructive" role="alert">
        {state.error}
      </p>
    );
  if (state?.success && state.message) return <p className="text-sm text-muted-foreground">{state.message}</p>;
  return null;
}

export function ExpectedDatesForm({
  poId,
  expectedDispatchOn,
  expectedDeliveryOn,
}: {
  poId: string;
  expectedDispatchOn: string;
  expectedDeliveryOn: string;
}) {
  const [state, action, pending] = useActionState<ActionState, FormData>(updateExpectedDates.bind(null, poId), undefined);
  return (
    <form action={action} className="space-y-3">
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label htmlFor="expectedDispatchOn">Expected dispatch</Label>
          <Input id="expectedDispatchOn" name="expectedDispatchOn" type="date" defaultValue={expectedDispatchOn} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="expectedDeliveryOn">Expected delivery</Label>
          <Input id="expectedDeliveryOn" name="expectedDeliveryOn" type="date" defaultValue={expectedDeliveryOn} />
        </div>
      </div>
      <Feedback state={state} />
      <Button type="submit" size="sm" disabled={pending}>
        {pending ? "Saving…" : "Save dates"}
      </Button>
    </form>
  );
}

export function DispatchForm({ poId }: { poId: string }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(addDispatch.bind(null, poId), undefined);
  return (
    <form action={action} className="space-y-3" key={state?.success ? "done" : "open"}>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label htmlFor="d-date">Dispatch date</Label>
          <Input id="d-date" name="dispatchDate" type="date" required />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="d-type">Dispatch type</Label>
          <select id="d-type" name="type" defaultValue="FULL" className={selectClass}>
            <option value="FULL">Full</option>
            <option value="PARTIAL">Partial</option>
          </select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="d-truck">Truck number</Label>
          <Input id="d-truck" name="truckNumber" maxLength={40} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="d-cap">Truck capacity</Label>
          <Input id="d-cap" name="truckCapacity" maxLength={40} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="d-charges">Transport charges</Label>
          <Input id="d-charges" name="transportCharges" type="number" min={0} step="0.01" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="d-remarks">Remarks</Label>
          <Input id="d-remarks" name="remarks" maxLength={500} />
        </div>
      </div>
      <Feedback state={state} />
      <Button type="submit" size="sm" disabled={pending}>
        {pending ? "Saving…" : "Record dispatch"}
      </Button>
    </form>
  );
}

export function ReceivingForm({ poId }: { poId: string }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(addReceiving.bind(null, poId), undefined);
  return (
    <form action={action} className="space-y-3" key={state?.success ? "done" : "open"}>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label htmlFor="r-date">Receiving date</Label>
          <Input id="r-date" name="receivingDate" type="date" required />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="r-type">Received</Label>
          <select id="r-type" name="type" defaultValue="FULL" className={selectClass}>
            <option value="FULL">Fully received</option>
            <option value="PARTIAL">Partially received</option>
            <option value="WITH_DAMAGE">Received with damage</option>
          </select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="r-sup">Supervisor name</Label>
          <Input id="r-sup" name="supervisorName" maxLength={80} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="r-damage">Damage details (if any)</Label>
          <Input id="r-damage" name="damageDetails" maxLength={500} />
        </div>
        <div className="col-span-2 space-y-1.5">
          <Label htmlFor="r-remarks">Remarks</Label>
          <Input id="r-remarks" name="remarks" maxLength={500} />
        </div>
      </div>
      <Feedback state={state} />
      <Button type="submit" size="sm" disabled={pending}>
        {pending ? "Saving…" : "Record receiving"}
      </Button>
    </form>
  );
}

/** Generates a fresh no-login form link and shows it once, ready to copy. */
export function FormLinkButton({ poId, kind, label }: { poId: string; kind: "DISPATCH" | "RECEIVING"; label: string }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(
    () => generateFormLink(poId, kind),
    undefined
  );
  return (
    <form action={action} className="space-y-1.5">
      <Button type="submit" variant="outline" size="sm" disabled={pending}>
        {pending ? "Creating…" : label}
      </Button>
      {state?.link && (
        <input readOnly value={state.link} aria-label={`${label} link`} onFocus={(e) => e.currentTarget.select()} className="block w-full rounded-md border border-input bg-muted/40 px-2 py-1 text-xs" />
      )}
      <Feedback state={state} />
    </form>
  );
}

export function EmailVendorButton({ poId }: { poId: string }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(() => emailPoToVendor(poId), undefined);
  return (
    <form action={action} className="space-y-1.5">
      <Button type="submit" variant="outline" size="sm" disabled={pending}>
        {pending ? "Sending…" : "Email PO to vendor"}
      </Button>
      <Feedback state={state} />
    </form>
  );
}
