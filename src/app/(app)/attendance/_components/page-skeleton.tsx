/** Shown the moment a tab is tapped, while the page's data loads. */
export function PageSkeleton() {
  return (
    <div role="status" aria-label="Loading" className="animate-pulse space-y-4">
      <div className="h-9 w-64 max-w-full rounded-lg bg-muted" />
      <div className="h-20 rounded-xl bg-muted" />
      <div className="h-72 rounded-xl bg-muted" />
    </div>
  );
}
