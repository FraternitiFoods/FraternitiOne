"use client";

import * as React from "react";
import { Eye, EyeOff } from "lucide-react";
import { cn } from "cn";
import { Input } from "@/components/ui/input";

/**
 * Password field with a show/hide toggle. Same input element throughout (only
 * `type` flips), so the typed value, caret, autofill and form submission are
 * unaffected. The toggle is a real button (`type="button"` so it never submits
 * the form) with a label that says what pressing it will do.
 */
function PasswordInput({
  className,
  disabled,
  large = false,
  ...props
}: Omit<React.ComponentProps<"input">, "type"> & { large?: boolean }) {
  const [visible, setVisible] = React.useState(false);
  const label = visible ? "Hide password" : "Show password";
  // `large` = the supervisor app login: taller field and a word on the button (Hinglish) instead of a tiny icon only.
  const word = visible ? "Chhupao" : "Dikhao";

  return (
    <div className="relative">
      <Input
        {...props}
        type={visible ? "text" : "password"}
        disabled={disabled}
        // Edge draws its own reveal icon on password inputs; hide it so there is only one eye.
        className={cn(large ? "pr-24 [&::-ms-reveal]:hidden" : "pr-10 [&::-ms-reveal]:hidden", className)}
      />
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        disabled={disabled}
        aria-label={label}
        aria-pressed={visible}
        title={label}
        className={cn("absolute inset-y-0 right-0 flex items-center justify-center rounded-r-lg text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50", large ? "w-24 gap-1.5 text-base font-medium" : "w-10")}
      >
        {visible ? <EyeOff className={large ? "size-5" : "size-4"} aria-hidden /> : <Eye className={large ? "size-5" : "size-4"} aria-hidden />}
        {large && <span>{word}</span>}
      </button>
    </div>
  );
}

export { PasswordInput };
