"use client";

import { cloneElement, useActionState, useState, type ReactElement } from "react";
import { saveStockItem, type GodownActionState } from "../actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export type EditableItem = { id: string; name: string; unit: string; minStock: number; isActive: boolean };

/** Add or edit a stock item: name, unit and the minimum that triggers the low-stock alert. */
export function ItemDialog({ item, trigger }: { item?: EditableItem; trigger: ReactElement<{ onClick?: () => void }> }) {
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
      <ItemDialogContent key={instanceKey} open={open} onOpenChange={setOpen} item={item} />
    </>
  );
}

function ItemDialogContent({ open, onOpenChange, item }: { open: boolean; onOpenChange: (o: boolean) => void; item?: EditableItem }) {
  const isEdit = !!item;
  const [state, action, pending] = useActionState<GodownActionState, FormData>(saveStockItem.bind(null, item?.id ?? null), undefined);
  const dialogOpen = open && !state?.success;

  return (
    <Dialog open={dialogOpen} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{isEdit ? "Edit item" : "Add stock item"}</DialogTitle>
          <DialogDescription>Stock comes in and goes out against an item. The quantity left is worked out from the Stock In and Stock Out entries.</DialogDescription>
        </DialogHeader>
        <form action={action} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="i-name">Item name</Label>
            <Input id="i-name" name="name" required maxLength={80} defaultValue={item?.name ?? ""} placeholder="e.g. Dome camera" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="i-unit">Unit</Label>
              <Input id="i-unit" name="unit" required maxLength={20} defaultValue={item?.unit ?? ""} placeholder="Nos, Mtr …" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="i-min">Minimum stock</Label>
              <Input id="i-min" name="minStock" inputMode="decimal" defaultValue={item && item.minStock ? String(item.minStock) : ""} placeholder="0 = no alert" />
            </div>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="isActive" defaultChecked={item ? item.isActive : true} />
            Active (an inactive item can&apos;t be used for new stock in or out)
          </label>
          {state?.error && <p className="text-sm text-destructive" role="alert">{state.error}</p>}
          <DialogFooter>
            <DialogClose render={<Button type="button" variant="outline" />}>Cancel</DialogClose>
            <Button type="submit" disabled={pending}>{pending ? "Saving…" : isEdit ? "Save" : "Add item"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
