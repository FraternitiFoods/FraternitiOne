"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import type { ActionResult } from "../actions";

/** Runs a Server Action once at a time: `pending` disables the buttons, so a double tap never sends it twice. */
export function useAction() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  function run(fn: () => Promise<ActionResult>, done: string, after?: () => void) {
    if (pending) return;
    startTransition(async () => {
      const r = await fn().catch((): ActionResult => ({ ok: false, error: "No internet. Please try again." }));
      if (!r.ok) return void toast.error(r.error);
      toast.success(done);
      after?.();
      router.refresh();
    });
  }
  return { pending, run };
}
