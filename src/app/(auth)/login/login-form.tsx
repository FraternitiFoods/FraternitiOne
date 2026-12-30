"use client";

import Link from "next/link";
import { useActionState, useEffect, useRef, useState } from "react";
import { login, type LoginState } from "./actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { Label } from "@/components/ui/label";

const LAST_IDENTIFIER_KEY = "fo_last_login";

export function LoginForm({ next, simple = false }: { next?: string; simple?: boolean }) {
  const [state, action, pending] = useActionState<LoginState, FormData>(
    login,
    undefined
  );

  if (simple) return <SimpleLoginForm next={next} state={state} action={action} pending={pending} />;

  return (
    <form action={action} className="space-y-4">
      {next && <input type="hidden" name="next" value={next} />}

      <div className="space-y-2">
        <Label htmlFor="identifier">Email, username or mobile number</Label>
        <Input
          id="identifier"
          name="identifier"
          type="text"
          autoComplete="username"
          required
          placeholder="you@fraterniti.co.in"
        />
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <Label htmlFor="password">Password</Label>
          <Link href="/forgot-password" className="text-xs text-muted-foreground hover:underline">
            Forgot password?
          </Link>
        </div>
        <PasswordInput
          id="password"
          name="password"
          autoComplete="current-password"
          required
        />
      </div>

      {state?.error && (
        <p className="text-sm text-destructive" role="alert">
          {state.error}
        </p>
      )}

      <Button type="submit" className="w-full" disabled={pending}>
        {pending ? "Signing in…" : "Sign in"}
      </Button>
    </form>
  );
}

/**
 * App login. Supervisors: mobile number + password only, big targets, Hinglish. Office staff tap the small button below for email or
 * username, in English (remembered, because their saved login has letters in it). React clears the form fields after a form action, so the number is put back by hand after a wrong password. Only the number is
 * remembered on the phone (never the password).
 */
function SimpleLoginForm({
  next,
  state,
  action,
  pending,
}: {
  next?: string;
  state: LoginState;
  action: (payload: FormData) => void;
  pending: boolean;
}) {
  const numberRef = useRef<HTMLInputElement>(null);
  const lastTyped = useRef("");
  const [office, setOffice] = useState(false);

  // On open: fill the remembered number into the field (DOM only, no state) and focus the password, else the number.
  useEffect(() => {
    let saved = "";
    try {
      saved = window.localStorage.getItem(LAST_IDENTIFIER_KEY) ?? "";
    } catch {
      // storage blocked: fine, the field just starts empty
    }
    if (saved && numberRef.current) numberRef.current.value = saved;
    // Read once from the phone's storage when the screen opens.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (/[a-z@]/i.test(saved)) setOffice(true);
    document.getElementById(saved ? "password" : "identifier")?.focus();
  }, []);

  // After a failed login React clears the form: put the number back and jump to the password.
  useEffect(() => {
    if (!state?.error) return;
    if (numberRef.current) numberRef.current.value = lastTyped.current;
    document.getElementById("password")?.focus();
  }, [state]);

  return (
    <form
      action={action}
      className="space-y-5"
      onSubmit={() => {
        lastTyped.current = numberRef.current?.value.trim() ?? "";
        try {
          window.localStorage.setItem(LAST_IDENTIFIER_KEY, lastTyped.current);
        } catch {
          // ignore
        }
      }}
    >
      {next && <input type="hidden" name="next" value={next} />}

      <div className="space-y-2">
        <Label htmlFor="identifier" className="text-base">
          {office ? "Email or username" : "Mobile number"}
        </Label>
        <Input
          id="identifier"
          name="identifier"
          type="text"
          inputMode={office ? "email" : "tel"}
          autoCapitalize="none"
          autoComplete="username"
          required
          placeholder={office ? "you@fraterniti.co.in" : "98765 43210"}
          ref={numberRef}
          className="h-14 rounded-xl px-4 text-lg md:text-lg"
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor="password" className="text-base">
          Password
        </Label>
        <PasswordInput
          id="password"
          name="password"
          autoComplete="current-password"
          required
          large
          className="h-14 rounded-xl px-4 text-lg md:text-lg"
        />
      </div>

      <div className="min-h-12" aria-live="polite">
        {state?.error && (
          <p className="rounded-xl bg-destructive/10 px-4 py-3 text-base font-medium text-destructive" role="alert">
            {state.error}
          </p>
        )}
      </div>

      <Button type="submit" className="h-14 w-full rounded-xl text-lg font-semibold" disabled={pending}>
        {office ? (pending ? "Signing in…" : "Log in") : pending ? "Ruko…" : "Login karo"}
      </Button>

      <p className="text-center text-base text-muted-foreground">{office ? "Forgot your password? Ask Admin." : "Password bhool gaye? Apne manager se baat karo."}</p>

      <button
        type="button"
        className="mx-auto block min-h-11 px-3 text-sm text-muted-foreground underline underline-offset-4"
        onClick={() => {
          setOffice((o) => !o);
          if (numberRef.current) {
            numberRef.current.value = "";
            numberRef.current.focus();
          }
        }}
      >
        {office ? "Site supervisor? Use mobile number" : "Office staff? Use email or username"}
      </button>
    </form>
  );
}
