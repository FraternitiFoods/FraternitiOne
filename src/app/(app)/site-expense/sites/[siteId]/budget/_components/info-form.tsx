"use client";

import { useActionState, useEffect } from "react";
import { toast } from "sonner";
import { saveSiteBudgetInfo, type BudgetActionState } from "../actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export type BudgetInfo = {
  projectName: string | null;
  startDate: string | null;
  endDate: string | null;
  location: string | null;
  managerName: string | null;
  areaSqft: number | null;
};

/** Project info (handoff section 8). Admin edits; everyone else sees the same fields read-only. */
export function InfoForm({ siteId, info, canEdit }: { siteId: string; info: BudgetInfo; canEdit: boolean }) {
  const [state, action, pending] = useActionState<BudgetActionState, FormData>(saveSiteBudgetInfo.bind(null, siteId), undefined);

  useEffect(() => {
    if (state?.success) toast.success(state.message ?? "Saved");
  }, [state]);

  const field = (id: string, label: string, el: React.ReactNode) => (
    <div className="space-y-1">
      <Label htmlFor={id}>{label}</Label>
      {el}
    </div>
  );

  return (
    <form action={action} className="space-y-3 rounded-xl bg-card p-4 ring-1 ring-foreground/10">
      <h2 className="text-sm font-semibold">Project info</h2>
      <fieldset disabled={!canEdit || pending} className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {field("bi-name", "Project name", <Input id="bi-name" name="projectName" defaultValue={info.projectName ?? ""} maxLength={120} />)}
        {field("bi-start", "Start date", <Input id="bi-start" name="startDate" type="date" defaultValue={info.startDate ?? ""} />)}
        {field("bi-end", "End date", <Input id="bi-end" name="endDate" type="date" defaultValue={info.endDate ?? ""} />)}
        {field("bi-loc", "Location", <Input id="bi-loc" name="location" defaultValue={info.location ?? ""} maxLength={120} />)}
        {field("bi-mgr", "Project / site manager", <Input id="bi-mgr" name="managerName" defaultValue={info.managerName ?? ""} maxLength={80} />)}
        {field("bi-area", "Area (sq ft)", <Input id="bi-area" name="areaSqft" inputMode="decimal" defaultValue={info.areaSqft ?? ""} />)}
      </fieldset>
      {state?.error && (
        <p className="text-sm text-destructive" role="alert">
          {state.error}
        </p>
      )}
      {canEdit && (
        <Button type="submit" size="sm" disabled={pending}>
          {pending ? "Saving…" : "Save project info"}
        </Button>
      )}
    </form>
  );
}
