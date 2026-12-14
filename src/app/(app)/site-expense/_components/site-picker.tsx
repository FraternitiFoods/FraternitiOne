"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { controlClass } from "./bits";

/** Site dropdown that keeps its choice in the URL (?site=), so pages stay server-rendered and shareable. */
export function SitePicker({ sites, value, allowAll, label = "Site" }: { sites: { id: string; name: string }[]; value: string | null; allowAll?: string; label?: string }) {
  const router = useRouter();
  const path = usePathname();
  const params = useSearchParams();
  return (
    <label className="flex items-center gap-2 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <select
        className={`${controlClass} max-w-[16rem]`}
        value={value ?? ""}
        onChange={(e) => {
          const next = new URLSearchParams(params.toString());
          if (e.target.value) next.set("site", e.target.value);
          else next.delete("site");
          next.delete("page");
          router.push(`${path}${next.size ? `?${next}` : ""}`);
        }}
      >
        {allowAll !== undefined && <option value="">{allowAll}</option>}
        {sites.map((s) => (
          <option key={s.id} value={s.id}>{s.name}</option>
        ))}
      </select>
    </label>
  );
}
