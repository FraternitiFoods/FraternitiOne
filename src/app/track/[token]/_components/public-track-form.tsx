"use client";

import { useActionState } from "react";
import { submitTrackForm, type PublicFormState } from "../actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const selectClass = "h-9 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm";

export function PublicTrackForm({ token, kind }: { token: string; kind: "DISPATCH" | "RECEIVING" }) {
  const [state, action, pending] = useActionState<PublicFormState, FormData>(submitTrackForm.bind(null, token), undefined);

  if (state?.success) {
    return (
      <p className="rounded-lg bg-muted px-3 py-3 text-sm" role="status">
        Thank you — your {kind === "DISPATCH" ? "dispatch" : "receiving"} details were recorded. You can close this page, or submit again for another consignment.
      </p>
    );
  }

  return (
    <form action={action} className="space-y-4">
      {kind === "DISPATCH" ? (
        <>
          <div className="space-y-1.5">
            <Label htmlFor="dispatchDate">Dispatch date</Label>
            <Input id="dispatchDate" name="dispatchDate" type="date" required />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="type">Dispatch type</Label>
            <select id="type" name="type" defaultValue="FULL" className={selectClass}>
              <option value="FULL">Full dispatch</option>
              <option value="PARTIAL">Partial dispatch</option>
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="truckNumber">Truck number</Label>
              <Input id="truckNumber" name="truckNumber" maxLength={40} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="truckCapacity">Truck capacity</Label>
              <Input id="truckCapacity" name="truckCapacity" maxLength={40} />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="transportCharges">Transport charges</Label>
            <Input id="transportCharges" name="transportCharges" type="number" min={0} step="0.01" />
          </div>
        </>
      ) : (
        <>
          <div className="space-y-1.5">
            <Label htmlFor="receivingDate">Receiving date</Label>
            <Input id="receivingDate" name="receivingDate" type="date" required />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="type">Material received</Label>
            <select id="type" name="type" defaultValue="FULL" className={selectClass}>
              <option value="FULL">Fully received</option>
              <option value="PARTIAL">Partially received</option>
              <option value="WITH_DAMAGE">Received with damage</option>
            </select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="supervisorName">Your name</Label>
            <Input id="supervisorName" name="supervisorName" maxLength={80} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="damageDetails">Damage details (required if damaged)</Label>
            <Input id="damageDetails" name="damageDetails" maxLength={500} />
          </div>
        </>
      )}
      <div className="space-y-1.5">
        <Label htmlFor="remarks">Remarks</Label>
        <Input id="remarks" name="remarks" maxLength={500} />
      </div>
      {state?.error && (
        <p className="text-sm text-destructive" role="alert">
          {state.error}
        </p>
      )}
      <Button type="submit" disabled={pending} className="w-full">
        {pending ? "Submitting…" : "Submit"}
      </Button>
    </form>
  );
}
