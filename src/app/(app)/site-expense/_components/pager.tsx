import Link from "next/link";

/** Previous / next with "page x of y" (server-side pagination, 50 per page). */
export function Pager({ page, pageCount, hrefFor }: { page: number; pageCount: number; hrefFor: (page: number) => string }) {
  if (pageCount <= 1) return null;
  const cls = "rounded-lg border border-border px-3 py-1.5 text-sm hover:bg-muted";
  return (
    <nav aria-label="Pages" className="flex items-center justify-center gap-3">
      {page > 1 ? <Link className={cls} href={hrefFor(page - 1)}>← Pichla</Link> : <span className={`${cls} opacity-40`}>← Pichla</span>}
      <span className="text-sm text-muted-foreground">Page {page} / {pageCount}</span>
      {page < pageCount ? <Link className={cls} href={hrefFor(page + 1)}>Agla →</Link> : <span className={`${cls} opacity-40`}>Agla →</span>}
    </nav>
  );
}
