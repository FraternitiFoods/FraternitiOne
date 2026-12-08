"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

/** Two-step delete. `onDelete` is a Server Action taking the row id. */
export function ConfirmDeleteButton({
  id,
  onDelete,
  question,
  doneMessage,
}: {
  id: string;
  onDelete: (id: string) => Promise<{ error?: string; success?: boolean }>;
  question: string;
  doneMessage: string;
}) {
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
    <span className="inline-flex flex-wrap items-center gap-1">
      <span className="text-xs">{question}</span>
      <Button
        type="button"
        size="xs"
        variant="destructive"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            const res = await onDelete(id);
            if (res.error) toast.error(res.error);
            else toast.success(doneMessage);
            setConfirming(false);
          })
        }
      >
        {pending ? "Deleting…" : "Yes"}
      </Button>
      <Button type="button" size="xs" variant="ghost" disabled={pending} onClick={() => setConfirming(false)}>
        No
      </Button>
    </span>
  );
}
