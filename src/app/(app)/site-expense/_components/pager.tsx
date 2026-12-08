import Link from "next/link";
import { Button } from "@/components/ui/button";

/** Previous / next links that keep the other URL filters. */
export function Pager({
  page,
  pageCount,
  basePath,
  params,
}: {
  page: number;
  pageCount: number;
  basePath: string;
  params: Record<string, string | null | undefined>;
}) {
  if (pageCount <= 1) return null;
  const href = (p: number) => {
    const sp = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) if (v) sp.set(k, v);
    sp.set("page", String(p));
    return `${basePath}?${sp.toString()}`;
  };
  return (
    <nav aria-label="Pagination" className="flex items-center justify-between text-sm text-muted-foreground">
      <span>Page {page} of {pageCount}</span>
      <div className="flex gap-2">
        {page > 1 && <Button nativeButton={false} size="sm" variant="outline" render={<Link href={href(page - 1)} />}>Previous</Button>}
        {page < pageCount && <Button nativeButton={false} size="sm" variant="outline" render={<Link href={href(page + 1)} />}>Next</Button>}
      </div>
    </nav>
  );
}
