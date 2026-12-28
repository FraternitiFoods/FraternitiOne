import Link from "next/link";

/** Shows / hides test supervisors on an Admin page, keeping the page's other filters. */
export function ShowTest({ path, params, on }: { path: string; params: Record<string, string | undefined>; on: boolean }) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v && k !== "test") q.set(k, v);
  if (!on) q.set("test", "1");
  const qs = q.toString();
  return (
    <Link href={qs ? `${path}?${qs}` : path} prefetch={false} className="flex h-9 w-fit items-center rounded-lg border px-3 text-sm text-muted-foreground hover:text-foreground">
      {on ? "Hide test" : "Show test"}
    </Link>
  );
}
