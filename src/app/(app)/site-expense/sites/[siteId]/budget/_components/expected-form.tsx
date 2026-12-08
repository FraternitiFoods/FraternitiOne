"use client";

import { useActionState, useEffect, type ReactNode } from "react";
import { toast } from "sonner";
import { saveSiteBudgetExpected, type BudgetActionState } from "../actions";
import { Button } from "@/components/ui/button";

/** Wraps the budget table so one Save writes every changed Expected cell. The inputs are plain fields inside `children`. */
export function ExpectedForm({ siteId, children }: { siteId: string; children: ReactNode }) {
  const [state, action, pending] = useActionState<BudgetActionState, FormData>(saveSiteBudgetExpected.bind(null, siteId), undefined);

  useEffect(() => {
    if (state?.success) toast.success(state.message ?? "Saved");
  }, [state]);

  return (
    <form action={action} className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">Type the Expected amount per item, then Save. A blank means no budget.</p>
        <Button type="submit" size="sm" disabled={pending}>
          {pending ? "Saving…" : "Save expected amounts"}
        </Button>
      </div>
      {state?.error && (
        <p className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive" role="alert">
          {state.error}
        </p>
      )}
      {children}
    </form>
  );
}
