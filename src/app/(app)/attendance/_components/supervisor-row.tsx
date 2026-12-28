"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { PasswordInput } from "@/components/ui/password-input";
import { deleteSupervisor, resetPhoneAction, resetSupervisorPassword, setSupervisorActive, setSupervisorSites, setSupervisorTest } from "../actions";

type Props = {
  id: string;
  name: string;
  mobile: string;
  isActive: boolean;
  isTest: boolean;
  phoneBound: boolean;
  siteIds: string[];
  sites: { id: string; name: string }[];
};

export function SupervisorRow({ id, name, mobile, isActive, isTest, phoneBound, siteIds, sites }: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<string[]>(siteIds);
  const [password, setPassword] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);

  function run(fn: () => Promise<{ ok: true } | { ok: false; error: string }>, okMsg: string, after?: () => void) {
    startTransition(async () => {
      const r = await fn();
      if (!r.ok) return void toast.error(r.error);
      toast.success(okMsg);
      after?.();
      router.refresh();
    });
  }

  return (
    <li className="space-y-2 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="font-medium">
            {name} {!isActive && <span className="ml-1 rounded-full bg-muted px-2 py-0.5 text-xs">Inactive</span>}
            {isTest && <span className="ml-1 rounded-full bg-sky-100 px-2 py-0.5 text-xs text-sky-900">Test</span>}
          </div>
          <div className="text-xs text-muted-foreground">
            {mobile} · {phoneBound ? "phone registered" : "phone not registered yet"} · {siteIds.length} site(s)
          </div>
        </div>
        <Button type="button" variant="outline" size="sm" onClick={() => setOpen((o) => !o)}>
          {open ? "Close" : "Edit"}
        </Button>
      </div>
      {open && (
        <div className="space-y-3 rounded-lg bg-muted/40 p-3">
          <div className="flex flex-wrap gap-2">
            {sites.map((s) => {
              const on = picked.includes(s.id);
              return (
                <button
                  key={s.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setPicked((cur) => (on ? cur.filter((x) => x !== s.id) : [...cur, s.id]))}
                  className={`rounded-full border px-3 py-1 text-sm ${on ? "border-primary bg-primary text-primary-foreground" : "bg-background"}`}
                >
                  {s.name}
                </button>
              );
            })}
          </div>
          <Button type="button" size="sm" disabled={pending} onClick={() => run(() => setSupervisorSites(id, picked), "Sites saved.")}>
            Save sites
          </Button>
          <div className="flex flex-wrap items-end gap-2">
            <div className="w-56">
              <PasswordInput value={password} onChange={(e) => setPassword(e.target.value)} placeholder="New password (8+)" autoComplete="new-password" />
            </div>
            <Button type="button" size="sm" variant="outline" disabled={pending || password.length < 8} onClick={() => run(() => resetSupervisorPassword(id, password), "Password changed.", () => setPassword(""))}>
              Change password
            </Button>
            <Button type="button" size="sm" variant="outline" disabled={pending || !phoneBound} onClick={() => run(() => resetPhoneAction(id), "Phone reset. The next phone they use becomes the registered phone.")}>
              Reset phone
            </Button>
            <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => run(() => setSupervisorTest(id, !isTest), isTest ? "Now a real supervisor: included in the sheet and emails." : "Marked as test: left out of the sheet, emails and exports.")}>
              {isTest ? "Mark as real" : "Mark as test"}
            </Button>
            <Button type="button" size="sm" variant={isActive ? "destructive" : "default"} disabled={pending} onClick={() => run(() => setSupervisorActive(id, !isActive), isActive ? "Supervisor deactivated." : "Supervisor activated.")}>
              {isActive ? "Deactivate" : "Activate"}
            </Button>
            {!confirmDelete ? (
              <Button type="button" size="sm" variant="outline" className="text-destructive" disabled={pending} onClick={() => setConfirmDelete(true)}>
                Delete
              </Button>
            ) : (
              <div className="flex flex-wrap items-center gap-2 rounded-lg border border-destructive/40 p-2">
                <span className="text-xs text-destructive">Deletes {name} and all their attendance history and photos. This cannot be undone. Use Deactivate to keep history.</span>
                <Button type="button" size="sm" variant="destructive" disabled={pending} onClick={() => run(() => deleteSupervisor(id), "Supervisor deleted.")}>
                  Yes, delete permanently
                </Button>
                <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => setConfirmDelete(false)}>
                  Cancel
                </Button>
              </div>
            )}
          </div>
        </div>
      )}
    </li>
  );
}
