"use client";

import { useActionState, useEffect, useRef } from "react";
import { toast } from "sonner";
import { grantSiteAccess, revokeSiteAccess, type ActionState } from "../actions";
import { SELECT_CLASS } from "./category-dialog";
import { Button } from "@/components/ui/button";

function RevokeButton({ accessId }: { accessId: string }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(revokeSiteAccess, undefined);

  useEffect(() => {
    if (state?.success) toast.success("Access removed");
  }, [state]);

  return (
    <form action={action}>
      <input type="hidden" name="accessId" value={accessId} />
      <Button type="submit" size="xs" variant="ghost" disabled={pending}>
        {pending ? "Removing…" : "Remove"}
      </Button>
    </form>
  );
}

export function SiteAccessManager({
  users,
  sites,
  access,
}: {
  users: { id: string; name: string; email: string }[];
  sites: { id: string; name: string }[];
  access: { id: string; userName: string; userEmail: string; siteName: string }[];
}) {
  const [state, action, pending] = useActionState<ActionState, FormData>(grantSiteAccess, undefined);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state?.success) {
      toast.success("Access added");
      formRef.current?.reset();
    }
  }, [state]);

  return (
    <div className="space-y-3 rounded-xl bg-card p-4 ring-1 ring-foreground/10">
      <form ref={formRef} action={action} className="flex flex-wrap items-end gap-3">
        <div className="min-w-52 flex-1 space-y-1">
          <label htmlFor="access-user" className="text-xs text-muted-foreground">
            User
          </label>
          <select id="access-user" name="userId" required defaultValue="" className={SELECT_CLASS}>
            <option value="" disabled>
              Choose a user…
            </option>
            {users.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name} ({u.email})
              </option>
            ))}
          </select>
        </div>
        <div className="min-w-52 flex-1 space-y-1">
          <label htmlFor="access-site" className="text-xs text-muted-foreground">
            Site
          </label>
          <select id="access-site" name="siteId" required defaultValue="" className={SELECT_CLASS}>
            <option value="" disabled>
              Choose a site…
            </option>
            {sites.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>
        <Button type="submit" size="sm" disabled={pending}>
          {pending ? "Adding…" : "Give access"}
        </Button>
        {state?.error && (
          <p className="w-full text-sm text-destructive" role="alert">
            {state.error}
          </p>
        )}
      </form>

      {access.length === 0 ? (
        <p className="border-t border-foreground/10 pt-3 text-sm text-muted-foreground">No site access given yet.</p>
      ) : (
        <ul className="divide-y divide-foreground/10 border-t border-foreground/10">
          {access.map((a) => (
            <li key={a.id} className="flex items-center justify-between gap-3 py-2 text-sm">
              <span>
                <span className="font-medium">{a.userName}</span>
                <span className="text-muted-foreground"> ({a.userEmail}) → </span>
                {a.siteName}
              </span>
              <RevokeButton accessId={a.id} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
