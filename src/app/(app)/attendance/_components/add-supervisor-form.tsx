"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PasswordInput } from "@/components/ui/password-input";
import { createSupervisor } from "../actions";

export function AddSupervisorForm({ sites }: { sites: { id: string; name: string }[] }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [siteIds, setSiteIds] = useState<string[]>([]);

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const fd = new FormData(form);
    setError(null);
    startTransition(async () => {
      const r = await createSupervisor({ name: fd.get("name"), mobile: fd.get("mobile"), password: fd.get("password"), siteIds, isTest: fd.get("isTest") === "on" });
      if (!r.ok) return setError(r.error);
      toast.success("Supervisor created. Give them the mobile number and password.");
      form.reset();
      setSiteIds([]);
      router.refresh();
    });
  }

  return (
    <form onSubmit={submit} className="space-y-3 rounded-xl border bg-card p-4">
      <h2 className="font-medium">New supervisor</h2>
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="space-y-1">
          <Label htmlFor="sup-name">Name</Label>
          <Input id="sup-name" name="name" required autoComplete="off" />
        </div>
        <div className="space-y-1">
          <Label htmlFor="sup-mobile">Mobile number</Label>
          <Input id="sup-mobile" name="mobile" type="tel" inputMode="numeric" required autoComplete="off" placeholder="98765 43210" />
        </div>
        <div className="space-y-1">
          <Label htmlFor="sup-password">Password (at least 8 characters)</Label>
          <PasswordInput id="sup-password" name="password" required autoComplete="new-password" />
        </div>
      </div>
      <fieldset className="space-y-1">
        <legend className="text-sm font-medium">Sites</legend>
        <div className="flex flex-wrap gap-2">
          {sites.map((s) => {
            const on = siteIds.includes(s.id);
            return (
              <button
                key={s.id}
                type="button"
                aria-pressed={on}
                onClick={() => setSiteIds((cur) => (on ? cur.filter((x) => x !== s.id) : [...cur, s.id]))}
                className={`rounded-full border px-3 py-1 text-sm ${on ? "border-primary bg-primary text-primary-foreground" : "bg-background"}`}
              >
                {s.name}
              </button>
            );
          })}
        </div>
      </fieldset>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="isTest" className="size-4" />
        Test supervisor (never in the Google Sheet, emails or exports)
      </label>
      {error && (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      )}
      <Button type="submit" disabled={pending}>
        {pending ? "Creating..." : "Create supervisor"}
      </Button>
    </form>
  );
}
