"use client";

import { Button } from "@/components/ui/button";

export default function SiteExpenseError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="rounded-xl bg-card p-8 text-center ring-1 ring-foreground/10">
      <h1 className="text-lg font-semibold">Kuch gadbad ho gayi</h1>
      <p className="mt-1 text-sm text-muted-foreground">Page load nahi ho paya. Dobara try karo; phir bhi na chale to batao.</p>
      <Button className="mt-4" onClick={reset}>Try again</Button>
    </div>
  );
}
