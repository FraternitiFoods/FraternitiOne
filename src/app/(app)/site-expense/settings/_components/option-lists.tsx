"use client";

import { useActionState, useEffect, useRef } from "react";
import { toast } from "sonner";
import { createOption, updateOption, type ActionState } from "../actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type Option = { id: string; value: string; label: string; isActive: boolean };

/** One row of an option list: edit the label, switch on/off. The code (`value`) never changes. */
function OptionRow({ option, canSwitchOff }: { option: Option; canSwitchOff: boolean }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(
    updateOption.bind(null, option.id),
    undefined
  );

  useEffect(() => {
    if (state?.success) toast.success("Saved");
  }, [state]);

  return (
    <form action={action} className="flex flex-wrap items-center gap-3">
      <span className="w-40 truncate font-mono text-xs text-muted-foreground" title="Code (does not change)">
        {option.value}
      </span>
      <Input name="label" defaultValue={option.label} required maxLength={60} className="max-w-56" aria-label="Label" />
      {canSwitchOff ? (
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="isActive" defaultChecked={option.isActive} />
          Active
        </label>
      ) : (
        <>
          <input type="hidden" name="isActive" value="on" />
          <span className="text-xs text-muted-foreground">Always on</span>
        </>
      )}
      <Button type="submit" size="sm" variant="outline" disabled={pending}>
        {pending ? "Saving…" : "Save"}
      </Button>
      {state?.error && (
        <span className="text-sm text-destructive" role="alert">
          {state.error}
        </span>
      )}
    </form>
  );
}

function AddOptionForm({ kind }: { kind: string }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(createOption, undefined);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state?.success) {
      toast.success("Option added");
      formRef.current?.reset();
    }
  }, [state]);

  return (
    <form ref={formRef} action={action} className="flex flex-wrap items-center gap-3 border-t border-foreground/10 pt-3">
      <input type="hidden" name="kind" value={kind} />
      <Input name="label" placeholder="New option…" required maxLength={60} className="max-w-56" aria-label="New option label" />
      <Button type="submit" size="sm" disabled={pending}>
        {pending ? "Adding…" : "Add"}
      </Button>
      {state?.error && (
        <span className="text-sm text-destructive" role="alert">
          {state.error}
        </span>
      )}
    </form>
  );
}

export function OptionList({
  kind,
  title,
  hint,
  options,
  canAdd,
  alwaysOnValues,
}: {
  kind: string;
  title: string;
  hint: string;
  options: Option[];
  canAdd: boolean;
  /** Codes that can't be switched off (and every code, for fixed lists). */
  alwaysOnValues: "all" | string[];
}) {
  return (
    <section className="space-y-3 rounded-xl bg-card p-4 ring-1 ring-foreground/10">
      <div>
        <h3 className="text-sm font-semibold">{title}</h3>
        <p className="text-xs text-muted-foreground">{hint}</p>
      </div>
      <div className="space-y-2">
        {options.map((o) => (
          <OptionRow
            key={o.id}
            option={o}
            canSwitchOff={alwaysOnValues !== "all" && !alwaysOnValues.includes(o.value)}
          />
        ))}
      </div>
      {canAdd && <AddOptionForm kind={kind} />}
    </section>
  );
}
