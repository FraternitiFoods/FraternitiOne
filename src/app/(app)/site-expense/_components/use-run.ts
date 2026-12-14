"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";
import type { ActionResult } from "../actions";

/**
 * Run a Server Action with a pending flag, an error toast and a refresh. `ok` runs only on success.
 * Returns whether it worked, so callers can revert an optimistic change when it did not.
 */
export function useRun() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  async function run<T extends object>(fn: () => Promise<ActionResult<T>>, opts: { success?: string; refresh?: boolean } = {}): Promise<ActionResult<T>> {
    let result: ActionResult<T> = { ok: false, error: "Kuch gadbad hui." };
    try {
      result = await fn();
    } catch {
      result = { ok: false, error: "Network / server dikkat - dobara try karo." };
    }
    if (!result.ok) toast.error(result.error);
    else {
      if (opts.success) toast.success(opts.success);
      if (opts.refresh !== false) startTransition(() => router.refresh());
    }
    return result;
  }
  return { run, pending };
}
