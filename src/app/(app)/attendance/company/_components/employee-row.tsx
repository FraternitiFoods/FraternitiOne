"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { resetPhoneAction } from "../../actions";
import { removeEmployee, saveEmployee, setEmployeeTest } from "../actions";
import { useAction } from "./use-action";

type Props = {
  id: string;
  name: string;
  login: string;
  role: string;
  isActive: boolean;
  on: boolean;
  isTest: boolean;
  phoneBound: boolean;
  officeIds: string[];
  offices: { id: string; name: string }[];
};

export function EmployeeRow({ id, name, login, role, isActive, on, isTest, phoneBound, officeIds, offices }: Props) {
  const { pending, run } = useAction();
  const [open, setOpen] = useState(false);
  const [confirmOff, setConfirmOff] = useState(false);
  // With a single office there is nothing to choose.
  const [picked, setPicked] = useState<string[]>(officeIds.length === 0 && offices.length === 1 ? [offices[0].id] : officeIds);
  const names = offices.filter((o) => officeIds.includes(o.id)).map((o) => o.name).join(", ");

  return (
    <li className="space-y-3 px-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="font-medium">
            {name} <span className="ml-1 text-xs font-normal text-muted-foreground">{role}</span>
            {!isActive && <span className="ml-1 rounded-full bg-muted px-2 py-0.5 text-xs">Inactive</span>}
            {isTest && on && <span className="ml-1 rounded-full bg-sky-100 px-2 py-0.5 text-xs text-sky-900">Test</span>}
          </div>
          <div className="text-xs break-words text-muted-foreground">
            {login}{on && ` · ${names} · ${phoneBound ? "phone registered" : "phone not registered yet"}`}
          </div>
        </div>
        <Button type="button" variant={on || open ? "outline" : "default"} size="sm" disabled={!on && offices.length === 0} onClick={() => setOpen((o) => !o)}>
          {open ? "Close" : on ? "Edit" : "Switch ON"}
        </Button>
      </div>
      {open && (
        <div className="space-y-3 rounded-lg bg-muted/40 p-3">
          <div className="text-xs text-muted-foreground">Office (one or more)</div>
          <div className="flex flex-wrap gap-2">
            {offices.map((o) => {
              const sel = picked.includes(o.id);
              return (
                <button key={o.id} type="button" aria-pressed={sel} onClick={() => setPicked((cur) => (sel ? cur.filter((x) => x !== o.id) : [...cur, o.id]))} className={`rounded-full border px-3 py-1 text-sm ${sel ? "border-primary bg-primary text-primary-foreground" : "bg-background"}`}>
                  {o.name}
                </button>
              );
            })}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" size="sm" disabled={pending || picked.length === 0} onClick={() => run(() => saveEmployee(id, picked), on ? "Offices saved." : `${name}: attendance is ON.`, () => setOpen(false))}>
              {pending ? "Saving..." : on ? "Save offices" : "Switch ON"}
            </Button>
            {on && (
              <>
                <Button type="button" size="sm" variant="outline" disabled={pending || !phoneBound} onClick={() => run(() => resetPhoneAction(id), "Phone reset. The next phone they use becomes the registered phone.")}>Reset phone</Button>
                <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => run(() => setEmployeeTest(id, !isTest), isTest ? "Now a real employee: included in the sheet and emails." : "Marked as test: left out of the sheet, emails and exports.")}>
                  {isTest ? "Mark as real" : "Mark as test"}
                </Button>
                {!confirmOff ? (
                  <Button type="button" size="sm" variant="outline" className="text-destructive" disabled={pending} onClick={() => setConfirmOff(true)}>Switch OFF</Button>
                ) : (
                  <div className="flex flex-wrap items-center gap-2 rounded-lg border border-destructive/40 p-2">
                    <span className="text-xs text-destructive">Tracking stops and {name} is logged out everywhere. Their history stays.</span>
                    <Button type="button" size="sm" variant="destructive" disabled={pending} onClick={() => run(() => removeEmployee(id), `${name}: attendance is OFF.`)}>Yes, switch OFF</Button>
                    <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => setConfirmOff(false)}>No</Button>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </li>
  );
}
