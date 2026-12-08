"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { deleteTokenLine } from "../actions";
import { Button } from "@/components/ui/button";

/** Two-step delete of a manual line (Accounts). */
export function DeleteLineButton({ lineId }: { lineId: string }) {
  const [confirming, setConfirming] = useState(false);
  const [pending, startTransition] = useTransition();

  if (!confirming) {
    return (
      <Button type="button" size="xs" variant="ghost" onClick={() => setConfirming(true)}>
        Delete
      </Button>
    );
  }
  return (
    <span className="inline-flex items-center gap-1">
      <Button
        type="button"
        size="xs"
        variant="destructive"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            const res = await deleteTokenLine(lineId);
            if (res.error) toast.error(res.error);
            else toast.success("Line deleted");
            setConfirming(false);
          })
        }
      >
        {pending ? "Deleting…" : "Yes, delete"}
      </Button>
      <Button type="button" size="xs" variant="ghost" disabled={pending} onClick={() => setConfirming(false)}>
        Keep
      </Button>
    </span>
  );
}
