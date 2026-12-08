"use client";

import { cloneElement, useActionState, useEffect, useState, type ReactElement } from "react";
import { toast } from "sonner";
import { createStockOut, updateStockOut, type GodownActionState } from "../actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { parseAmount } from "@/lib/site-expense-calc";
import { availableToSend, lineValue } from "@/lib/site-expense-godown-calc";
import { money } from "../../_components/format-money";

const SELECT_CLASS =
  "h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30";

export type ItemStock = { id: string; name: string; unit: string; totalIn: number; totalOut: number; avgRate: number };

export type EditableStockOut = {
  id: string;
  date: string;
  itemId: string;
  itemName: string;
  unit: string;
  qty: number;
  rate: number;
  siteId: string;
  challanOrReceiver: string | null;
  remark: string | null;
};

/**
 * Send stock to a site. It shows what the godown holds and what this will book
 * to the site's ledger (quantity x the average rate) before saving; the server
 * blocks anything above the stock in hand. On an edit the item and the rate it
 * was sent at stay.
 */
export function StockOutDialog({
  stockOut,
  items,
  sites,
  today,
  trigger,
}: {
  stockOut?: EditableStockOut;
  items: ItemStock[];
  sites: { id: string; name: string }[];
  today: string;
  trigger: ReactElement<{ onClick?: () => void }>;
}) {
  const [open, setOpen] = useState(false);
  const [instanceKey, setInstanceKey] = useState(0);
  return (
    <>
      {cloneElement(trigger, {
        onClick: () => {
          setInstanceKey((k) => k + 1);
          setOpen(true);
        },
      })}
      <StockOutDialogContent key={instanceKey} open={open} onOpenChange={setOpen} stockOut={stockOut} items={items} sites={sites} today={today} />
    </>
  );
}

function StockOutDialogContent({
  open,
  onOpenChange,
  stockOut,
  items,
  sites,
  today,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  stockOut?: EditableStockOut;
  items: ItemStock[];
  sites: { id: string; name: string }[];
  today: string;
}) {
  const isEdit = !!stockOut;
  const [state, action, pending] = useActionState<GodownActionState, FormData>(
    isEdit ? updateStockOut.bind(null, stockOut.id) : createStockOut,
    undefined
  );
  const dialogOpen = open && !state?.success;
  const [itemId, setItemId] = useState(stockOut?.itemId ?? "");
  const [qty, setQty] = useState(stockOut ? String(stockOut.qty) : "");

  useEffect(() => {
    if (state?.success && state.message) toast.message(state.message);
  }, [state]);

  const item = items.find((i) => i.id === itemId);
  const available = item ? availableToSend({ totalIn: item.totalIn, totalOut: item.totalOut, excludeOutQty: stockOut?.qty }) : null;
  const rate = stockOut ? stockOut.rate : item?.avgRate ?? null;
  const q = parseAmount(qty);
  const value = q !== null && rate !== null ? lineValue(q, rate) : null;
  const over = q !== null && available !== null && q > available;
  const unit = stockOut?.unit ?? item?.unit ?? "";

  return (
    <Dialog open={dialogOpen} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{isEdit ? "Edit stock out" : "Add stock out"}</DialogTitle>
          <DialogDescription>
            Sending stock to a site adds an entry (quantity × average rate) to that site&apos;s ledger. {isEdit ? "Editing it updates that entry." : ""}
          </DialogDescription>
        </DialogHeader>
        <form action={action} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="so-date">Date</Label>
              <Input id="so-date" name="date" type="date" defaultValue={stockOut?.date ?? today} max={today} min="2020-01-01" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="so-item">Item</Label>
              {isEdit ? (
                <>
                  <Input id="so-item" value={stockOut.itemName} readOnly disabled />
                  <input type="hidden" name="itemId" value={stockOut.itemId} />
                </>
              ) : (
                <select id="so-item" name="itemId" required value={itemId} onChange={(e) => setItemId(e.target.value)} className={SELECT_CLASS}>
                  <option value="" disabled>Choose an item…</option>
                  {items.map((i) => (
                    <option key={i.id} value={i.id}>{i.name}</option>
                  ))}
                </select>
              )}
            </div>
          </div>

          {item && (
            <p className="rounded-lg bg-foreground/5 px-3 py-2 text-sm">
              In the godown: <b className="tabular-nums">{available} {unit}</b> · average rate <b className="tabular-nums">{money(item.avgRate)}</b>
              {isEdit && <span className="text-muted-foreground"> (this stock out was sent at {money(stockOut.rate)})</span>}
            </p>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="so-qty">Quantity{unit ? ` (${unit})` : ""}</Label>
              <Input id="so-qty" name="qty" required inputMode="decimal" value={qty} onChange={(e) => setQty(e.target.value)} aria-invalid={over} />
            </div>
            <div className="space-y-1.5">
              <Label>Value booked to the site</Label>
              <div className="flex h-8 items-center rounded-lg bg-foreground/5 px-2.5 text-sm tabular-nums">{value === null ? "—" : money(value)}</div>
            </div>
          </div>
          {over && <p className="text-sm text-destructive" role="alert">Only {available} {unit} in the godown.</p>}

          <div className="space-y-1.5">
            <Label htmlFor="so-site">Site</Label>
            <select id="so-site" name="siteId" required defaultValue={stockOut?.siteId ?? ""} className={SELECT_CLASS}>
              <option value="" disabled>Choose a site…</option>
              {sites.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="so-ch">Challan / receiver</Label>
              <Input id="so-ch" name="challanOrReceiver" maxLength={120} defaultValue={stockOut?.challanOrReceiver ?? ""} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="so-remark">Remark</Label>
              <Input id="so-remark" name="remark" maxLength={300} defaultValue={stockOut?.remark ?? ""} />
            </div>
          </div>
          {state?.error && <p className="text-sm text-destructive" role="alert">{state.error}</p>}
          <DialogFooter>
            <DialogClose render={<Button type="button" variant="outline" />}>Cancel</DialogClose>
            <Button type="submit" disabled={pending || over}>{pending ? "Saving…" : isEdit ? "Save" : "Send stock"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
