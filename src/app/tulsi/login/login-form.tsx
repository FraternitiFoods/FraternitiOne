"use client";

import { useActionState } from "react";
import { loginAction, type FormState } from "../actions";

export function LoginForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(loginAction, {});
  return (
    <form action={action} className="flex flex-col gap-3">
      <label className="text-[12px] font-bold">
        Email
        <input name="email" type="email" autoComplete="username" required placeholder="you@example.com" className="mt-1 font-normal" />
      </label>
      <label className="text-[12px] font-bold">
        Password
        <input name="password" type="password" autoComplete="current-password" required placeholder="Enter password" className="mt-1 font-normal" />
      </label>
      {state.error && <p role="alert" className="text-[13px] font-semibold text-(--t-rust)">{state.error}</p>}
      <button disabled={pending} className="mt-1 rounded-[10px] bg-(--t-green) py-2.5 text-[13px] font-bold text-white disabled:opacity-60">
        {pending ? "Signing in…" : "Sign in"}
      </button>
    </form>
  );
}
