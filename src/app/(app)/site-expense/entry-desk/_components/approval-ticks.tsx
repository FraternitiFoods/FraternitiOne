"use client";

import { useTransition } from "react";
import { CheckIcon } from "lucide-react";
import { toast } from "sonner";
import { cn } from "cn";
import { setExpenseApproval } from "../../actions";
import { formatDateTime } from "@/lib/format";
import type { ExpenseTick, SlotInfo } from "@/lib/site-expense-data";

/**
 * The three approver ticks of one expense. Everyone can see them; a slot is a
 * live button only for the user it is linked to (the server re-checks).
 */
export function ApprovalTicks({
  expenseId,
  slots,
  ticks,
  mySlotIds,
}: {
  expenseId: string;
  slots: SlotInfo[];
  ticks: ExpenseTick[];
  mySlotIds: string[];
}) {
  const [pending, startTransition] = useTransition();

  function toggle(slotId: string, next: boolean) {
    startTransition(async () => {
      const res = await setExpenseApproval(expenseId, slotId, next);
      if (res.error) toast.error(res.error);
    });
  }

  return (
    <div className="flex items-center gap-1.5">
      {slots.map((slot) => {
        const tick = ticks.find((t) => t.slotId === slot.id);
        const ticked = tick?.approved ?? false;
        const mine = mySlotIds.includes(slot.id);
        const title = ticked
          ? `${slot.label}: approved${tick?.byName ? ` by ${tick.byName}` : ""} on ${formatDateTime(tick!.at)}`
          : `${slot.label}: not approved${mine ? " (click to approve)" : ""}`;
        return (
          <button
            key={slot.id}
            type="button"
            title={title}
            aria-label={title}
            aria-pressed={ticked}
            disabled={!mine || pending}
            onClick={() => toggle(slot.id, !ticked)}
            className={cn(
              "flex size-7 items-center justify-center rounded-md border text-xs transition-colors",
              ticked ? "border-emerald-600 bg-emerald-600 text-white" : "border-input text-transparent",
              mine && !pending && "cursor-pointer hover:border-foreground/60",
              !mine && "cursor-default opacity-70"
            )}
          >
            {ticked ? <CheckIcon className="size-4" /> : <span className="text-[10px] text-muted-foreground">{slot.label.charAt(0)}</span>}
          </button>
        );
      })}
    </div>
  );
}
