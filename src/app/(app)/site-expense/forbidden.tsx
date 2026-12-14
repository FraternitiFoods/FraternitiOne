export default function Forbidden() {
  return (
    <div className="rounded-xl bg-card p-8 text-center ring-1 ring-foreground/10">
      <h1 className="text-lg font-semibold">403 — Forbidden</h1>
      <p className="mt-1 text-sm text-muted-foreground">Site Expense abhi sirf Admin ke liye hai. Aapke account ko access nahi hai.</p>
    </div>
  );
}
