import Link from "next/link";
import { forbidden } from "next/navigation";
import { requireSiteExpenseUser } from "@/lib/site-expense-access";
import { siteExpenseScope } from "@/lib/permissions";
import { getSitesOverview } from "@/lib/site-expense-data";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDate } from "@/lib/format";
import { SiteExpenseSubNav } from "../_components/sub-nav";
import { money } from "../_components/format-money";

const SORTS = {
  name: "Name",
  left: "Left to reimburse",
  paid: "Total paid",
  last: "Last entry",
} as const;
type SortKey = keyof typeof SORTS;

const SILENT_AFTER_DAYS = 7;

/** Handoff section 8: every site with its money picture; click one for its ledger. */
export default async function SitesPage(props: PageProps<"/site-expense/sites">) {
  const user = await requireSiteExpenseUser();
  if (siteExpenseScope(user) === "NONE") forbidden();

  const sp = await props.searchParams;
  const q = (typeof sp.q === "string" ? sp.q : "").trim().toLowerCase();
  const sortParam = typeof sp.sort === "string" ? sp.sort : "name";
  const sort: SortKey = sortParam in SORTS ? (sortParam as SortKey) : "name";

  let sites = await getSitesOverview(user);
  if (q) sites = sites.filter((s) => s.name.toLowerCase().includes(q));
  sites = [...sites].sort((a, b) => {
    if (sort === "left") return b.left - a.left || a.name.localeCompare(b.name);
    if (sort === "paid") return b.paid - a.paid || a.name.localeCompare(b.name);
    if (sort === "last") return (b.lastEntryAt ?? "").localeCompare(a.lastEntryAt ?? "") || a.name.localeCompare(b.name);
    return a.name.localeCompare(b.name);
  });

  return (
    <div className="space-y-6">
      <PageHeader title="Site Expense" subtitle="Each site's ledger: paid, received and left to reimburse." isFranchisee={false} />
      <SiteExpenseSubNav active="sites" />

      <form method="get" className="flex flex-wrap items-end gap-2">
        <Input name="q" defaultValue={q} placeholder="Search sites…" className="max-w-64" aria-label="Search sites" />
        <select
          name="sort"
          defaultValue={sort}
          aria-label="Sort by"
          className="h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none dark:bg-input/30"
        >
          {Object.entries(SORTS).map(([value, label]) => (
            <option key={value} value={value}>Sort: {label}</option>
          ))}
        </select>
        <Button type="submit" size="sm">Apply</Button>
      </form>

      <div className="overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10 [&_[data-slot=table-container]]:max-h-[75vh] [&_thead_th]:sticky [&_thead_th]:top-0 [&_thead_th]:z-10 [&_thead_th]:bg-card">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead>Site</TableHead>
              <TableHead className="text-right">Entries</TableHead>
              <TableHead className="text-right">Paid</TableHead>
              <TableHead className="text-right">Received</TableHead>
              <TableHead className="text-right">Left to reimburse</TableHead>
              <TableHead>Last entry</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {sites.length === 0 && (
              <TableRow>
                <TableCell colSpan={6} className="py-10 text-center text-sm text-muted-foreground">
                  {q ? "No site matches your search." : "No sites available."}
                </TableCell>
              </TableRow>
            )}
            {sites.map((s) => (
              <TableRow key={s.id}>
                <TableCell className="font-medium">
                  <Link href={`/site-expense/sites/${s.id}`} className="underline-offset-2 hover:underline">{s.name}</Link>
                </TableCell>
                <TableCell className="text-right">{s.count}</TableCell>
                <TableCell className="text-right">{money(s.paid)}</TableCell>
                <TableCell className="text-right">{money(s.received)}</TableCell>
                <TableCell className="text-right font-medium">{money(s.left)}</TableCell>
                <TableCell className="whitespace-nowrap">
                  {s.lastEntryAt ? (
                    <>
                      {formatDate(s.lastEntryAt)}
                      {s.silentDays !== null && s.silentDays >= SILENT_AFTER_DAYS && (
                        <Badge variant="destructive" className="ml-2">Silent {s.silentDays} days</Badge>
                      )}
                    </>
                  ) : (
                    <span className="text-muted-foreground">No entries yet</span>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
