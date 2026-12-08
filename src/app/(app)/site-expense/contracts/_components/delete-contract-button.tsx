"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { deleteContract } from "../actions";
import { Button } from "@/components/ui/button";

/** Two-step delete (Admin). The server refuses while entries are tagged to the contract. */
export function DeleteContractButton({ contractId, redirectTo }: { contractId: string; redirectTo?: string }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [pending, startTransition] = useTransition();

  if (!confirming) {
    return (
      <Button type="button" size="sm" variant="destructive" onClick={() => setConfirming(true)}>
        Delete contract
      </Button>
    );
  }
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <span className="text-sm">Delete this contract?</span>
      <Button
        type="button"
        size="sm"
        variant="destructive"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            const res = await deleteContract(contractId);
            if (res.error) {
              toast.error(res.error);
              setConfirming(false);
              return;
            }
            toast.success("Contract deleted");
            if (redirectTo) router.push(redirectTo);
          })
        }
      >
        {pending ? "Deleting…" : "Yes, delete"}
      </Button>
      <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => setConfirming(false)}>
        Keep it
      </Button>
    </span>
  );
}
