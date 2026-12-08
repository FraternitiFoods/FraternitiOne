"use client";

import { cloneElement, useActionState, useState, type ReactElement } from "react";
import { createCategory, updateCategory, type ActionState } from "../actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
  DialogClose,
} from "@/components/ui/dialog";

export const SELECT_CLASS =
  "h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30";

export const FORM_GROUP_LABELS = {
  MISTRI: "Mistri list",
  MATERIAL: "Material list",
  TRAVEL: "Travel list",
  NONE: "Entry Desk only",
} as const;

export type EditableCategory = {
  id: string;
  mainGroup: string;
  name: string;
  formGroup: keyof typeof FORM_GROUP_LABELS | "OTHERS";
  isActive: boolean;
};

/**
 * Add or edit a budget category (Admin). Outer/inner split so each open gets
 * fresh form state (same pattern as the Site BOQ vendor dialogs). Pass
 * `category` to edit, omit it to add.
 */
export function CategoryDialog({
  category,
  groups,
  trigger,
}: {
  category?: EditableCategory;
  groups: string[];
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
      <CategoryDialogContent key={instanceKey} open={open} onOpenChange={setOpen} category={category} groups={groups} />
    </>
  );
}

function CategoryDialogContent({
  open,
  onOpenChange,
  category,
  groups,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  category?: EditableCategory;
  groups: string[];
}) {
  const isEdit = !!category;
  const boundAction = isEdit ? updateCategory.bind(null, category.id) : createCategory;
  const [state, action, pending] = useActionState<ActionState, FormData>(boundAction, undefined);
  const dialogOpen = open && !state?.success;

  return (
    <Dialog open={dialogOpen} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{isEdit ? "Edit category" : "Add category"}</DialogTitle>
          <DialogDescription>
            It becomes available in the Entry Desk and Budget Category dropdowns. It only shows on the supervisor form
            if you pick a form list below.
          </DialogDescription>
        </DialogHeader>

        <form action={action} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="mainGroup">Group</Label>
            <Input
              id="mainGroup"
              name="mainGroup"
              list="expense-category-groups"
              defaultValue={category?.mainGroup ?? ""}
              required
              placeholder="e.g. 2. Interior Work"
            />
            <datalist id="expense-category-groups">
              {groups.map((g) => (
                <option key={g} value={g} />
              ))}
            </datalist>
            <p className="text-xs text-muted-foreground">Pick an existing group or type a new one.</p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="name">Name</Label>
            <Input id="name" name="name" defaultValue={category?.name ?? ""} required />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="formGroup">Shows on the New Expense form under</Label>
            <select
              id="formGroup"
              name="formGroup"
              defaultValue={category && category.formGroup !== "OTHERS" ? category.formGroup : "NONE"}
              className={SELECT_CLASS}
            >
              {Object.entries(FORM_GROUP_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="isActive" defaultChecked={category ? category.isActive : true} />
            Active
          </label>

          {state?.error && (
            <p className="text-sm text-destructive" role="alert">
              {state.error}
            </p>
          )}

          <DialogFooter>
            <DialogClose render={<Button type="button" variant="outline" />}>Cancel</DialogClose>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : isEdit ? "Save" : "Add category"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
