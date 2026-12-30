"use client";

import { Button } from "@/components/ui/button";

/** Grey until something changed, then blue. */
export function SaveButton({ dirty, pending, onClick, children = "Save" }: { dirty: boolean; pending: boolean; onClick: () => void; children?: string }) {
  return (
    <Button
      type="button"
      disabled={!dirty || pending}
      // Keeps the focus where it is: an address box that commits on blur would move this button from under the pointer.
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className={dirty ? "bg-blue-600 text-white hover:bg-blue-700" : "bg-muted text-muted-foreground"}
    >
      {pending ? "Saving..." : children}
    </Button>
  );
}
