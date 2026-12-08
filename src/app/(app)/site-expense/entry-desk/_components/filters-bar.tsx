import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { CategoryChoice } from "@/lib/site-expense-data";
import type { EntryDeskFilters } from "@/lib/site-expense-input";

const SELECT_CLASS =
  "h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30";

/** Plain GET form: filters live in the URL (shareable, back-button friendly, no client state). */
export function FiltersBar({
  filters,
  sites,
  payers,
  categories,
  today,
}: {
  filters: EntryDeskFilters;
  sites: { id: string; name: string }[];
  payers: { value: string; label: string }[];
  categories: CategoryChoice[];
  today: string;
}) {
  const groups = [...new Set(categories.map((c) => c.mainGroup))];
  return (
    <form method="get" className="space-y-3 rounded-xl bg-card p-4 ring-1 ring-foreground/10">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <div className="space-y-1">
          <Label htmlFor="f-from">From date</Label>
          <Input id="f-from" name="from" type="date" defaultValue={filters.from ?? ""} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="f-to">To date</Label>
          <Input id="f-to" name="to" type="date" defaultValue={filters.to ?? ""} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="f-site">Site</Label>
          <select id="f-site" name="site" defaultValue={filters.siteId ?? ""} className={SELECT_CLASS}>
            <option value="">All sites</option>
            {sites.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="f-payer">Who paid</Label>
          <select id="f-payer" name="payer" defaultValue={filters.payer ?? ""} className={SELECT_CLASS}>
            <option value="">Anyone</option>
            {payers.map((p) => (
              <option key={p.value} value={p.value}>{p.label}</option>
            ))}
          </select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="f-approval">Approval</Label>
          <select id="f-approval" name="approval" defaultValue={filters.approval ?? ""} className={SELECT_CLASS}>
            <option value="">Any</option>
            <option value="PENDING">Pending (no ticks)</option>
            <option value="PARTLY">Partly approved</option>
            <option value="FULL">Fully approved</option>
          </select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="f-category">Category</Label>
          <select id="f-category" name="category" defaultValue={filters.categoryId ?? ""} className={SELECT_CLASS}>
            <option value="">All categories</option>
            {groups.map((g) => (
              <optgroup key={g} label={g}>
                {categories.filter((c) => c.mainGroup === g).map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </optgroup>
            ))}
          </select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="f-photo">Bill photo</Label>
          <select id="f-photo" name="photo" defaultValue={filters.photo ?? ""} className={SELECT_CLASS}>
            <option value="">Any</option>
            <option value="yes">Has photo</option>
            <option value="no">No photo</option>
          </select>
        </div>
        <label className="flex items-end gap-2 pb-1.5 text-sm">
          <input type="checkbox" name="noTax" value="1" defaultChecked={filters.noTaxInvoice} />
          No tax invoice
        </label>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm">Apply filters</Button>
        <Button nativeButton={false} size="sm" variant="outline" render={<Link href="/site-expense/entry-desk" />}>Clear</Button>
        <Button nativeButton={false} size="sm" variant="ghost" render={<Link href={`/site-expense/entry-desk?from=${today}&to=${today}`} />}>Today only</Button>
      </div>
    </form>
  );
}
