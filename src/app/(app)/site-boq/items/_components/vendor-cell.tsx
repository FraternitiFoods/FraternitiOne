"use client";

import { useActionState, useRef } from "react";
import { updateSiteItemVendor, type ActionState } from "../actions";

/**
 * Per-site Final Vendor (the sheet's PerSiteVendor). Admin picks which
 * vendor's rate applies to this site's line; "Default" follows the item's own
 * default vendor. Everyone else (and a locked site) just sees the name.
 */
export function VendorCell({
  siteId,
  itemId,
  vendors,
  siteVendorId,
  effectiveVendorName,
  defaultVendorName,
  editable,
  locked,
}: {
  siteId: string;
  itemId: string;
  vendors: { id: string; name: string }[];
  /** This site's own choice, or null when it follows the item default. */
  siteVendorId: string | null;
  /** Name of the vendor actually in effect for this site (own choice or default). */
  effectiveVendorName: string | null;
  defaultVendorName: string | null;
  editable: boolean;
  locked?: boolean;
}) {
  const boundAction = updateSiteItemVendor.bind(null, siteId, itemId);
  const [state, action, pending] = useActionState<ActionState, FormData>(boundAction, undefined);
  const formRef = useRef<HTMLFormElement>(null);

  if (!editable) {
    return <span title={locked ? "Site is locked" : undefined}>{effectiveVendorName ?? "—"}</span>;
  }

  return (
    <form ref={formRef} action={action} className="flex flex-col gap-0.5">
      <select
        key={siteVendorId ?? ""}
        name="vendorId"
        defaultValue={siteVendorId ?? ""}
        disabled={pending}
        aria-label="Final vendor for this site"
        onChange={() => formRef.current?.requestSubmit()}
        className="h-7 w-full min-w-32 rounded-md border border-input bg-transparent px-1.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50"
      >
        <option value="">Default{defaultVendorName ? ` (${defaultVendorName})` : ""}</option>
        {vendors.map((v) => (
          <option key={v.id} value={v.id}>
            {v.name}
          </option>
        ))}
      </select>
      {state?.error && <span className="text-[10px] text-destructive">{state.error}</span>}
    </form>
  );
}
