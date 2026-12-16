"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { PasswordInput } from "@/components/ui/password-input";
import { resetPhoneAction, resetSupervisorPassword, setSupervisorActive, setSupervisorSites } from "../actions";

type Props = {
  id: string;
  name: string;
  mobile: string;
  isActive: boolean;
  phoneBound: boolean;
  siteIds: string[];
  sites: { id: string; name: string }[];
};

export function SupervisorRow({ id, name, mobile, isActive, phoneBound, siteIds, sites }: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<string[]>(siteIds);
  const [password, setPassword] = useState("");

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
          </div>
          <div className="text-xs text-muted-foreground">
            {mobile} · {phoneBound ? "phone registered" : "phone not registered yet"} · {siteIds.length} site(s)
          </div>
        </div>
        <Button type="button" variant="outline" size="sm" onClick={() => setOpen((o) => !o)}>
          {open ? "Band karo" : "Edit"}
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
          <Button type="button" size="sm" disabled={pending} onClick={() => run(() => setSupervisorSites(id, picked), "Sites save ho gayi.")}>
            Sites save karo
          </Button>
          <div className="flex flex-wrap items-end gap-2">
            <div className="w-56">
              <PasswordInput value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Naya password (8+)" autoComplete="new-password" />
            </div>
            <Button type="button" size="sm" variant="outline" disabled={pending || password.length < 8} onClick={() => run(() => resetSupervisorPassword(id, password), "Password badal gaya.", () => setPassword(""))}>
              Password badlo
            </Button>
            <Button type="button" size="sm" variant="outline" disabled={pending || !phoneBound} onClick={() => run(() => resetPhoneAction(id), "Phone reset ho gaya. Agla phone naya registered phone banega.")}>
              Reset phone
            </Button>
            <Button type="button" size="sm" variant={isActive ? "destructive" : "default"} disabled={pending} onClick={() => run(() => setSupervisorActive(id, !isActive), isActive ? "Supervisor band kiya." : "Supervisor chalu kiya.")}>
              {isActive ? "Deactivate" : "Activate"}
            </Button>
          </div>
        </div>
      )}
    </li>
  );
}
