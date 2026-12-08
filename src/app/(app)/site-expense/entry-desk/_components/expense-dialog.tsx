"use client";

import { useActionState, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { FileIcon, Loader2Icon, PaperclipIcon } from "lucide-react";
import { deleteExpense, updateExpenseAccounting, type ExpenseActionState } from "../../actions";
import { uploadExpenseFile } from "../../_components/upload-expense-file";
import { money } from "../../_components/format-money";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogClose,
} from "@/components/ui/dialog";
import { formatDate, formatDateTime } from "@/lib/format";
import { receivedIsEditable } from "@/lib/site-expense-calc";
import type { CategoryChoice, ExpenseRow } from "@/lib/site-expense-data";

type Option = { value: string; label: string };

export type ExpenseDialogLists = {
  categories: CategoryChoice[];
  payers: Option[];
  modes: Option[];
  payTypes: Option[];
  tokenSections: Option[];
  /** Contracts of each site, for the Contractor tag (an entry can only be tagged to a contract of its own site). */
  contractsBySite: Record<string, Option[]>;
};

export type ExpenseDialogPerms = { accounts: boolean; admin: boolean };

const SELECT_CLASS =
  "h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30";

function labelOf(list: Option[], value: string | null): string {
  if (!value) return "—";
  return list.find((o) => o.value === value)?.label ?? value;
}

/** Row details in one place: bill photos, payment proof, Accounts' fields, Admin delete. Outer/inner split = fresh state per open. */
export function ExpenseDialog({
  row,
  lists,
  perms,
}: {
  row: ExpenseRow;
  lists: ExpenseDialogLists;
  perms: ExpenseDialogPerms;
}) {
  const [open, setOpen] = useState(false);
  const [instanceKey, setInstanceKey] = useState(0);
  return (
    <>
      <Button
        type="button"
        size="xs"
        variant="outline"
        onClick={() => {
          setInstanceKey((k) => k + 1);
          setOpen(true);
        }}
      >
        Open
      </Button>
      <ExpenseDialogContent key={instanceKey} open={open} onOpenChange={setOpen} row={row} lists={lists} perms={perms} />
    </>
  );
}

function FileLinks({ files, empty }: { files: ExpenseRow["bills"]; empty: string }) {
  if (files.length === 0) return <p className="text-sm text-muted-foreground">{empty}</p>;
  return (
    <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
      {files.map((f) => (
        <li key={f.id}>
          <a
            href={`/api/site-expense/files/${f.id}`}
            target="_blank"
            rel="noreferrer"
            className="flex aspect-square items-center justify-center overflow-hidden rounded-lg ring-1 ring-foreground/10 hover:ring-foreground/40"
            title={f.fileName}
          >
            {f.mimeType.startsWith("image/") ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={`/api/site-expense/files/${f.id}`} alt={f.fileName} className="size-full object-cover" loading="lazy" />
            ) : (
              <span className="flex flex-col items-center gap-1 p-2 text-center text-[11px] break-all text-muted-foreground">
                <FileIcon className="size-6" />
                {f.fileName}
              </span>
            )}
          </a>
        </li>
      ))}
    </ul>
  );
}

function ProofSection({ row, canUpload, canRemove }: { row: ExpenseRow; canUpload: boolean; canRemove: boolean }) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<string | null>(null);

  async function upload(list: FileList | null) {
    if (!list) return;
    for (const file of Array.from(list)) {
      setBusy(`Uploading ${file.name}…`);
      try {
        const u = await uploadExpenseFile({ kind: "PROOF", expenseId: row.id, file, onProgress: () => {} });
        const res = await fetch("/api/site-expense/files/confirm", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ expenseId: row.id, storageKey: u.storageKey, fileName: u.fileName, mimeType: u.mimeType, size: u.size }),
        });
        const body = (await res.json()) as { error?: string };
        if (!res.ok) throw new Error(body.error ?? "Could not save the proof.");
        toast.success("Proof added");
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Upload failed.");
      }
    }
    setBusy(null);
    router.refresh();
  }

  async function remove(id: string) {
    setBusy("Removing…");
    const res = await fetch(`/api/site-expense/files/${id}`, { method: "DELETE" });
    setBusy(null);
    if (!res.ok) toast.error(((await res.json()) as { error?: string }).error ?? "Could not remove it.");
    else toast.success("Proof removed");
    router.refresh();
  }

  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold">Payment proof</h3>
        {canUpload && (
          <>
            <Button type="button" size="sm" variant="outline" disabled={busy !== null} onClick={() => inputRef.current?.click()}>
              {busy ? <Loader2Icon className="animate-spin" /> : <PaperclipIcon />} Add proof
            </Button>
            <input ref={inputRef} type="file" multiple accept="image/*,application/pdf" className="hidden" onChange={(e) => { void upload(e.target.files); e.target.value = ""; }} />
          </>
        )}
      </div>
      {busy && <p className="text-xs text-muted-foreground">{busy}</p>}
      <FileLinks files={row.proofs} empty="No payment proof yet." />
      {canRemove && row.proofs.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {row.proofs.map((f) => (
            <Button key={f.id} type="button" size="xs" variant="ghost" disabled={busy !== null} onClick={() => void remove(f.id)}>
              Remove {f.fileName}
            </Button>
          ))}
        </div>
      )}
    </section>
  );
}

function AccountingForm({ row, lists, onDone }: { row: ExpenseRow; lists: ExpenseDialogLists; onDone: () => void }) {
  const [state, action, pending] = useActionState<ExpenseActionState, FormData>(
    async (prev, formData) => {
      const res = await updateExpenseAccounting(row.id, prev, formData);
      if (res?.success) {
        toast.success("Saved");
        onDone();
      }
      return res;
    },
    undefined
  );
  const editableReceived = receivedIsEditable(row.payer);
  const groups = [...new Set(lists.categories.map((c) => c.mainGroup))];
  const contracts = lists.contractsBySite[row.siteId] ?? [];

  return (
    <form action={action} className="space-y-3">
      <h3 className="text-sm font-semibold">Accounts</h3>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1">
          <Label htmlFor={`recv-${row.id}`}>Amount received (₹)</Label>
          {editableReceived ? (
            <Input id={`recv-${row.id}`} name="amountReceived" inputMode="decimal" defaultValue={row.amountReceived ? String(row.amountReceived) : ""} placeholder="0" />
          ) : (
            <>
              <Input id={`recv-${row.id}`} value={money(row.amountReceived)} readOnly disabled />
              <p className="text-[11px] text-muted-foreground">Auto = Paid (this payer is not owed).</p>
            </>
          )}
        </div>
        <div className="space-y-1">
          <Label htmlFor={`pt-${row.id}`}>Pay type</Label>
          <select id={`pt-${row.id}`} name="payType" defaultValue={row.payType ?? ""} className={SELECT_CLASS}>
            <option value="">—</option>
            {lists.payTypes.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
        </div>
      </div>
      <div className="space-y-1">
        <Label htmlFor={`bc-${row.id}`}>Budget category (final)</Label>
        <select id={`bc-${row.id}`} name="budgetCategoryId" defaultValue={row.budgetCategoryId ?? ""} className={SELECT_CLASS}>
          <option value="">Same as the form ({row.particulars})</option>
          {groups.map((g) => (
            <optgroup key={g} label={g}>
              {lists.categories.filter((c) => c.mainGroup === g).map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </optgroup>
          ))}
        </select>
      </div>
      <div className="space-y-1">
        <Label htmlFor={`ct-${row.id}`}>Contractor (contract of this site)</Label>
        <select id={`ct-${row.id}`} name="contractId" defaultValue={row.contractId ?? ""} className={SELECT_CLASS}>
          <option value="">{contracts.length === 0 ? "— No contracts for this site —" : "— None —"}</option>
          {contracts.map((o) => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </select>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1">
          <Label htmlFor={`td-${row.id}`}>Token date</Label>
          <Input id={`td-${row.id}`} name="tokenDate" type="date" defaultValue={row.tokenDate ?? ""} />
        </div>
        <div className="space-y-1">
          <Label htmlFor={`ts-${row.id}`}>Token section</Label>
          <select id={`ts-${row.id}`} name="tokenSection" defaultValue={row.tokenSection ?? ""} className={SELECT_CLASS}>
            <option value="">—</option>
            {lists.tokenSections.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
        </div>
      </div>
      {state?.error && <p className="text-sm text-destructive" role="alert">{state.error}</p>}
      <Button type="submit" size="sm" disabled={pending}>{pending ? "Saving…" : "Save accounts"}</Button>
    </form>
  );
}

function DeleteSection({ row, onDeleted }: { row: ExpenseRow; onDeleted: () => void }) {
  const [confirming, setConfirming] = useState(false);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  if (row.source === "STOCK_OUT") {
    return <p className="text-xs text-muted-foreground">This entry comes from a Godown stock-out; delete the stock-out to remove it.</p>;
  }
  return (
    <div className="space-y-2 border-t border-foreground/10 pt-3">
      {!confirming ? (
        <Button type="button" size="sm" variant="destructive" onClick={() => setConfirming(true)}>Delete expense</Button>
      ) : (
        <div className="space-y-2 rounded-lg bg-destructive/10 p-3">
          <p className="text-sm">Delete this expense? It disappears from the ledger, totals and budget. This is recorded in the audit log.</p>
          <div className="flex gap-2">
            <Button
              type="button"
              size="sm"
              variant="destructive"
              disabled={pending}
              onClick={() =>
                startTransition(async () => {
                  const res = await deleteExpense(row.id);
                  if (res.error) setError(res.error);
                  else { toast.success("Expense deleted"); onDeleted(); }
                })
              }
            >
              {pending ? "Deleting…" : "Yes, delete"}
            </Button>
            <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => setConfirming(false)}>Keep it</Button>
          </div>
        </div>
      )}
      {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
    </div>
  );
}

function ExpenseDialogContent({
  open,
  onOpenChange,
  row,
  lists,
  perms,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  row: ExpenseRow;
  lists: ExpenseDialogLists;
  perms: ExpenseDialogPerms;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{row.particulars}{row.travelRoute ? ` (${row.travelRoute})` : ""}</DialogTitle>
          <DialogDescription>
            {row.siteName} · {formatDate(row.expenseDate)} · entered {formatDateTime(row.enteredAt)} by {row.filledBy}
          </DialogDescription>
        </DialogHeader>

        <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
          <div><dt className="text-xs text-muted-foreground">Paid</dt><dd className="font-medium">{money(row.amountPaid)}</dd></div>
          <div><dt className="text-xs text-muted-foreground">Received</dt><dd className="font-medium">{money(row.amountReceived)}</dd></div>
          <div><dt className="text-xs text-muted-foreground">Who paid</dt><dd>{labelOf(lists.payers, row.payer)}</dd></div>
          <div><dt className="text-xs text-muted-foreground">Mode</dt><dd>{labelOf(lists.modes, row.modeOfPayment)}</dd></div>
          <div><dt className="text-xs text-muted-foreground">Tax invoice</dt><dd>{row.taxInvoice ? "Yes" : "No"}</dd></div>
          <div><dt className="text-xs text-muted-foreground">Vendor / bill</dt><dd>{row.vendorBillDetails ?? "—"}</dd></div>
          <div className="col-span-2"><dt className="text-xs text-muted-foreground">Details</dt><dd className="whitespace-pre-wrap">{row.details ?? "—"}</dd></div>
        </dl>

        <section className="space-y-2">
          <h3 className="text-sm font-semibold">Bill photos</h3>
          <FileLinks files={row.bills} empty="No bill photo." />
        </section>

        <ProofSection row={row} canUpload={perms.accounts} canRemove={perms.admin} />
        {perms.accounts && <AccountingForm row={row} lists={lists} onDone={() => undefined} />}
        {perms.admin && <DeleteSection row={row} onDeleted={() => onOpenChange(false)} />}

        <DialogFooter>
          <DialogClose render={<Button type="button" variant="outline" />}>Close</DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
