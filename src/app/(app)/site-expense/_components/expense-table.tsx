import { ImageIcon, PaperclipIcon } from "lucide-react";
import { cn } from "cn";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { formatDate, formatDateTime } from "@/lib/format";
import { amountTone, approvalStatus, countTicks, APPROVAL_STATUS_LABELS } from "@/lib/site-expense-calc";
import type { ExpenseRow, SlotInfo } from "@/lib/site-expense-data";
import { money } from "./format-money";
import { ApprovalTicks } from "../entry-desk/_components/approval-ticks";
import { ExpenseDialog, type ExpenseDialogLists, type ExpenseDialogPerms } from "../entry-desk/_components/expense-dialog";

const TONE_CLASS = {
  NORMAL: "",
  YELLOW: "rounded bg-amber-500/15 px-1.5 py-0.5 text-amber-700 dark:text-amber-400",
  GREEN: "rounded bg-emerald-500/15 px-1.5 py-0.5 text-emerald-700 dark:text-emerald-400",
} as const;

function labelOf(list: { value: string; label: string }[], value: string | null): string {
  if (!value) return "—";
  return list.find((o) => o.value === value)?.label ?? value;
}

/**
 * The expense rows of the Entry Desk and of a site ledger (handoff section 7:
 * the ledger is "the same columns minus site"). Server component; the ticks
 * and the row dialog are the only client parts.
 */
export function ExpenseTable({
  rows,
  slots,
  lists,
  perms,
  mySlotIds,
  showSite,
}: {
  rows: ExpenseRow[];
  slots: SlotInfo[];
  lists: ExpenseDialogLists;
  perms: ExpenseDialogPerms;
  mySlotIds: string[];
  showSite: boolean;
}) {
  const columns = 17 - (showSite ? 0 : 1);
  return (
    <div className="overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10 [&_[data-slot=table-container]]:max-h-[75vh] [&_thead_th]:sticky [&_thead_th]:top-0 [&_thead_th]:z-10 [&_thead_th]:bg-card">
      <Table>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead>Entered</TableHead>
            {showSite && <TableHead>Site</TableHead>}
            <TableHead>Date</TableHead>
            <TableHead>Particulars</TableHead>
            <TableHead className="text-right">Paid</TableHead>
            <TableHead className="text-right">Received</TableHead>
            <TableHead>Filled by</TableHead>
            <TableHead>Bill</TableHead>
            <TableHead>Details</TableHead>
            <TableHead>Approved</TableHead>
            <TableHead>Budget category</TableHead>
            <TableHead>Contractor</TableHead>
            <TableHead>Pay type</TableHead>
            <TableHead>Token</TableHead>
            <TableHead>Approvals</TableHead>
            <TableHead>Proof</TableHead>
            <TableHead />
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.length === 0 && (
            <TableRow>
              <TableCell colSpan={columns} className="py-10 text-center text-sm text-muted-foreground">
                No expenses to show.
              </TableCell>
            </TableRow>
          )}
          {rows.map((row) => {
            const ticked = countTicks(row.ticks);
            const status = approvalStatus(ticked, slots.length);
            const tone = amountTone(ticked, slots.length);
            return (
              <TableRow key={row.id}>
                <TableCell className="text-xs whitespace-nowrap text-muted-foreground">{formatDateTime(row.enteredAt)}</TableCell>
                {showSite && <TableCell className="font-medium">{row.siteName}</TableCell>}
                <TableCell className="whitespace-nowrap">{formatDate(row.expenseDate)}</TableCell>
                <TableCell className="max-w-56 whitespace-normal">
                  {row.particulars}
                  {row.travelRoute && <span className="block text-xs text-muted-foreground">{row.travelRoute}</span>}
                  {row.source !== "FORM" && <Badge variant="outline" className="ml-1">{row.source === "MANUAL" ? "Manual" : "Stock out"}</Badge>}
                </TableCell>
                <TableCell className="text-right whitespace-nowrap">
                  <span className={cn("font-medium", TONE_CLASS[tone])} title={`${ticked} of ${slots.length} approved`}>{money(row.amountPaid)}</span>
                </TableCell>
                <TableCell className="text-right whitespace-nowrap">{money(row.amountReceived)}</TableCell>
                <TableCell className="whitespace-nowrap">{row.filledBy}</TableCell>
                <TableCell>
                  {row.bills.length > 0 ? (
                    <span className="inline-flex items-center gap-1 text-xs"><ImageIcon className="size-3.5" />{row.bills.length}</span>
                  ) : row.source === "STOCK_OUT" ? (
                    <span className="text-xs text-muted-foreground">—</span>
                  ) : (
                    <span className="text-xs text-destructive">None</span>
                  )}
                  {!row.taxInvoice && row.source !== "STOCK_OUT" && <span className="block text-[11px] text-muted-foreground">No tax invoice</span>}
                </TableCell>
                <TableCell className="max-w-48 whitespace-normal text-xs text-muted-foreground">{row.details ?? row.vendorBillDetails ?? "—"}</TableCell>
                <TableCell className="whitespace-nowrap text-xs">{APPROVAL_STATUS_LABELS[status]}</TableCell>
                <TableCell className="max-w-40 whitespace-normal text-xs">{row.budgetCategoryName ?? <span className="text-muted-foreground">Same as form</span>}</TableCell>
                <TableCell className="max-w-40 whitespace-normal text-xs">{row.contractLabel ?? <span className="text-muted-foreground">—</span>}</TableCell>
                <TableCell className="text-xs">{labelOf(lists.payTypes, row.payType)}</TableCell>
                <TableCell className="text-xs whitespace-nowrap">
                  {row.tokenDate ? `${formatDate(row.tokenDate)} · ${labelOf(lists.tokenSections, row.tokenSection)}` : "—"}
                </TableCell>
                <TableCell><ApprovalTicks expenseId={row.id} slots={slots} ticks={row.ticks} mySlotIds={mySlotIds} /></TableCell>
                <TableCell>
                  {row.proofs.length > 0 ? (
                    <span className="inline-flex items-center gap-1 text-xs" title="Payment proof added"><PaperclipIcon className="size-3.5" />{row.proofs.length}</span>
                  ) : (
                    <span className="text-xs text-muted-foreground">—</span>
                  )}
                </TableCell>
                <TableCell className="text-right">
                  <ExpenseDialog row={row} lists={lists} perms={perms} />
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}
