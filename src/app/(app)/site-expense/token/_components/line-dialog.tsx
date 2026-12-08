"use client";

import { cloneElement, useActionState, useState, type ReactElement } from "react";
import { saveTokenLine, type TokenActionState } from "../actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { PAY_COLS, type PayCol } from "@/lib/site-expense-token-calc";

export type EditableLine = {
  id: string;
  date: string | null;
  location: string | null;
  particulars: string;
  requested: Record<PayCol, number>;
};

/**
 * Add or edit one vendor / misc line (handoff section 11: date, location,
 * particulars, requested amount in A / B / P). Outer/inner split so every open
 * starts with fresh form state. Pass `line` to edit.
 */
export function LineDialog({
  date,
  section,
  sectionLabel,
  payLabels,
  line,
  trigger,
}: {
  date: string;
  section: string;
  sectionLabel: string;
  payLabels: Record<PayCol, string>;
  line?: EditableLine;
  trigger: ReactElement<{ onClick?: () => void }>;
}) {
  const [open, setOpen] = useState(false);
  const [instanceKey, setInstanceKey] = useState(0);
  return (
    <>
      {cloneElement(trigger, {
        onClick: () => {
          setInstanceKey((k) => k + 1);
          setOpen(true);
        },
      })}
      <LineDialogContent
        key={instanceKey}
        open={open}
        onOpenChange={setOpen}
        date={date}
        section={section}
        sectionLabel={sectionLabel}
        payLabels={payLabels}
        line={line}
      />
    </>
  );
}

function LineDialogContent({
  open,
  onOpenChange,
  date,
  section,
  sectionLabel,
  payLabels,
  line,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  date: string;
  section: string;
  sectionLabel: string;
  payLabels: Record<PayCol, string>;
  line?: EditableLine;
}) {
  const isEdit = !!line;
  const [state, action, pending] = useActionState<TokenActionState, FormData>(
    saveTokenLine.bind(null, date, line?.id ?? null, section),
    undefined
  );
  const dialogOpen = open && !state?.success;

  return (
    <Dialog open={dialogOpen} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{isEdit ? "Edit line" : `Add a line to ${sectionLabel}`}</DialogTitle>
          <DialogDescription>Type what to send. What has been given is entered on the token page afterwards.</DialogDescription>
        </DialogHeader>

        <form action={action} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="lineDate">Date</Label>
              <Input id="lineDate" name="lineDate" type="date" defaultValue={line?.date ?? date} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="location">Location</Label>
              <Input id="location" name="location" defaultValue={line?.location ?? ""} maxLength={120} />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="particulars">Particulars</Label>
            <Input id="particulars" name="particulars" required maxLength={200} defaultValue={line?.particulars ?? ""} />
          </div>
          <div className="space-y-1.5">
            <Label>Requested amount (₹)</Label>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {PAY_COLS.map((c) => (
                <div key={c} className="space-y-1">
                  <label htmlFor={`req-${c}`} className="text-xs text-muted-foreground">
                    {payLabels[c]}
                  </label>
                  <Input
                    id={`req-${c}`}
                    name={`requested${c}`}
                    inputMode="decimal"
                    placeholder="0"
                    defaultValue={line && line.requested[c] ? String(line.requested[c]) : ""}
                  />
                </div>
              ))}
            </div>
          </div>

          {state?.error && (
            <p className="text-sm text-destructive" role="alert">
              {state.error}
            </p>
          )}

          <DialogFooter>
            <DialogClose render={<Button type="button" variant="outline" />}>Cancel</DialogClose>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : isEdit ? "Save" : "Add line"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
