"use client";

import { useActionState, useEffect } from "react";
import { GIVEN_FORM_ID } from "./given-form-id";
import { toast } from "sonner";
import { saveTokenGiven, type TokenActionState } from "../actions";
import { Button } from "@/components/ui/button";

/** The id the Given inputs in the tables point at with their `form` attribute, so the table itself never sits inside a <form> (the line dialogs live in it too). */

export function GivenForm({ date }: { date: string }) {
  const [state, action, pending] = useActionState<TokenActionState, FormData>(saveTokenGiven.bind(null, date), undefined);

  useEffect(() => {
    if (state?.success) toast.success(state.message ?? "Saved");
  }, [state]);

  return (
    <form id={GIVEN_FORM_ID} action={action} className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-card p-4 ring-1 ring-foreground/10">
      <p className="text-sm text-muted-foreground">Type what has been given in the Given columns, then save. Saving marks an entry paid once its given total reaches the requested amount.</p>
      <div className="flex items-center gap-3">
        {state?.error && (
          <span className="text-sm text-destructive" role="alert">
            {state.error}
          </span>
        )}
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : "Save given amounts"}
        </Button>
      </div>
    </form>
  );
}
