"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

type Target =
  | { kind: "entry-proof"; entryId: string }
  | { kind: "token-proof"; day: string; rowKey: string }
  | { kind: "contract-letter"; contractId: string };

/** Pick a file (image or PDF, max 10 MB) and upload it straight to storage: presign -> PUT -> confirm. */
export function UploadButton({ target, label = "Upload", size = "sm" }: { target: Target; label?: string; size?: "xs" | "sm" }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const router = useRouter();

  async function onPick(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    try {
      const pre = await fetch("/api/site-expense/files/presign", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind: target.kind, mimeType: file.type, size: file.size }),
      });
      const p = await pre.json();
      if (!pre.ok) throw new Error(p.error ?? "Upload nahi ho paya.");
      const put = await fetch(p.uploadUrl, { method: "PUT", body: file, headers: p.devLocal ? undefined : { "Content-Type": file.type } });
      if (!put.ok) throw new Error("File storage me nahi gayi - dobara try karo.");
      const conf = await fetch("/api/site-expense/files/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...target, key: p.key, fileName: file.name, mimeType: file.type, size: file.size }),
      });
      const c = await conf.json();
      if (!conf.ok) throw new Error(c.error ?? "Upload confirm nahi hua.");
      toast.success("File upload ho gayi.");
      router.refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Upload nahi ho paya.");
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  return (
    <>
      <input ref={input} type="file" hidden accept="image/jpeg,image/png,image/webp,application/pdf" onChange={(e) => onPick(e.target.files?.[0])} />
      <Button type="button" variant="outline" size={size} disabled={busy} onClick={() => input.current?.click()}>
        {busy ? "Upload ho raha…" : label}
      </Button>
    </>
  );
}
