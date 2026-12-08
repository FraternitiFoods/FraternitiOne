"use client";

import { cloneElement, useActionState, useState, type ReactElement } from "react";
import { saveStockIn, type GodownActionState } from "../actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { parseAmount } from "@/lib/site-expense-calc";
import { lineValue } from "@/lib/site-expense-godown-calc";
import { money } from "../../_components/format-money";

const SELECT_CLASS =
  "h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30";

export type EditableStockIn = {
  id: string;
  date: string;
  itemName: string;
  unit: string;
  qty: number;
  rate: number;
  vendor: string | null;
  billNo: string | null;
  remark: string | null;
};

/** Add (omit `stockIn`) or edit a Stock In. The amount is quantity x rate, shown live. The item can't change on an edit. */
export function StockInDialog({
  stockIn,
  items,
  today,
  trigger,
}: {
  stockIn?: EditableStockIn;
  items: { id: string; name: string; unit: string }[];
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
      <StockInDialogContent key={instanceKey} open={open} onOpenChange={setOpen} stockIn={stockIn} items={items} today={today} />
    </>
  );
}

function StockInDialogContent({
  open,
  onOpenChange,
  stockIn,
  items,
  today,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  stockIn?: EditableStockIn;
  items: { id: string; name: string; unit: string }[];
  today: string;
}) {
  const isEdit = !!stockIn;
  const [state, action, pending] = useActionState<GodownActionState, FormData>(saveStockIn.bind(null, stockIn?.id ?? null), undefined);
  const dialogOpen = open && !state?.success;
  const [qty, setQty] = useState(stockIn ? String(stockIn.qty) : "");
  const [rate, setRate] = useState(stockIn ? String(stockIn.rate) : "");
  const q = parseAmount(qty);
  const r = parseAmount(rate);
  const amount = q !== null && r !== null ? lineValue(q, r) : null;

  return (
    <Dialog open={dialogOpen} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{isEdit ? "Edit stock in" : "Add stock in"}</DialogTitle>
          <DialogDescription>
            {isEdit
              ? "Changing the rate here doesn't change entries already created by stock outs."
              : "Goods that arrived at the godown. The rate feeds the item's average rate."}
          </DialogDescription>
        </DialogHeader>
        <form action={action} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="si-date">Date</Label>
              <Input id="si-date" name="date" type="date" defaultValue={stockIn?.date ?? today} max={today} min="2020-01-01" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="si-item">Item</Label>
              {isEdit ? (
                <Input id="si-item" value={stockIn.itemName} readOnly disabled />
              ) : (
                <select id="si-item" name="itemId" required defaultValue="" className={SELECT_CLASS}>
                  <option value="" disabled>Choose an item…</option>
                  {items.map((i) => (
                    <option key={i.id} value={i.id}>{i.name} ({i.unit})</option>
                  ))}
                </select>
              )}
            </div>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="si-qty">Quantity</Label>
              <Input id="si-qty" name="qty" required inputMode="decimal" value={qty} onChange={(e) => setQty(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="si-rate">Rate per unit (₹)</Label>
              <Input id="si-rate" name="rate" required inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>Amount</Label>
              <div className="flex h-8 items-center rounded-lg bg-foreground/5 px-2.5 text-sm tabular-nums">{amount === null ? "—" : money(amount)}</div>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="si-vendor">Vendor</Label>
              <Input id="si-vendor" name="vendor" maxLength={120} defaultValue={stockIn?.vendor ?? ""} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="si-bill">Bill / PO no.</Label>
              <Input id="si-bill" name="billNo" maxLength={60} defaultValue={stockIn?.billNo ?? ""} />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="si-remark">Remark</Label>
            <Input id="si-remark" name="remark" maxLength={300} defaultValue={stockIn?.remark ?? ""} />
          </div>
          {state?.error && <p className="text-sm text-destructive" role="alert">{state.error}</p>}
          <DialogFooter>
            <DialogClose render={<Button type="button" variant="outline" />}>Cancel</DialogClose>
            <Button type="submit" disabled={pending}>{pending ? "Saving…" : isEdit ? "Save" : "Add stock in"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
