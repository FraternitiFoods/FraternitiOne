import { db } from "@/lib/db";
import { getBudgetPage } from "@/lib/site-expense/data-budget";
import { Card, Empty } from "../_components/bits";
import { BudgetView } from "../_components/budget-view";
import { SitePicker } from "../_components/site-picker";

export default async function BudgetPage(props: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await props.searchParams;
  const sites = await db.siteExpSite.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } });
  const siteId = (typeof sp.site === "string" && sites.some((s) => s.id === sp.site) ? sp.site : sites[0]?.id) ?? null;
  const data = siteId ? await getBudgetPage(siteId) : null;
  return (
    <div className="space-y-4">
      <SitePicker sites={sites} value={siteId} />
      {data ? <BudgetView key={data.site.id} data={data} /> : <Card><Empty>Pehle ek site banao (&quot;New site &amp; category&quot; tab).</Empty></Card>}
    </div>
  );
}
