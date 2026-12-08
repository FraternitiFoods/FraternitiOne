"use client";

import { Button } from "@/components/ui/button";

/** Shown when any Site Expense page throws (e.g. the database is unreachable). */
export default function SiteExpenseError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div role="alert" className="rounded-xl bg-card p-8 text-center ring-1 ring-foreground/10">
      <h2 className="text-sm font-semibold">Could not load this page</h2>
      <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">
        Something went wrong while loading. Your data is safe. Try again in a few seconds.
      </p>
      <Button className="mt-4" size="sm" onClick={reset}>Try again</Button>
    </div>
  );
}
