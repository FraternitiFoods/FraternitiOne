import Link from "next/link";
import { requireTulsiUser } from "@/lib/tulsi/auth";
import { getStores } from "@/lib/tulsi/data";
import { AS_OF_YEAR, cumulativeShare, openStores, sum } from "@/lib/tulsi/calc";
import { formatRupees } from "@/lib/tulsi/format";
import { cityRows, tierSummary } from "@/lib/tulsi/report";
import { Badge, Card, Grid, PageHeader, Stat, TableWrap } from "../../_components/ui";

export default async function LocationsPage({ searchParams }: { searchParams: Promise<{ tier?: string }> }) {
  await requireTulsiUser();
  const { tier: tierParam } = await searchParams;
  const tier = ["1", "2", "3"].includes(tierParam ?? "") ? Number(tierParam) : null;
  const stores = await getStores();
  const tiers = tierSummary(stores);
  const rows = cityRows(stores)
    .filter((r) => tier === null || r.tier === tier)
    .sort((a, b) => b.toDate - a.toDate);
  const filtered = openStores(stores).filter((s) => tier === null || s.tier === tier);
  const chip = (active: boolean) =>
    `rounded-[10px] border border-(--t-green) px-4 py-2 text-[13px] font-bold ${active ? "bg-(--t-green) text-white" : "bg-(--t-card)"}`;
  return (
    <>
      <PageHeader title="Earnings by location" subtitle={`Total to date, years 1–${AS_OF_YEAR}`} />
      <div className="mb-4 flex flex-wrap gap-2">
        <Link href="/tulsi/locations" className={chip(tier === null)}>All tiers</Link>
        {[1, 2, 3].map((t) => (
          <Link key={t} href={`/tulsi/locations?tier=${t}`} className={chip(tier === t)}>Tier {t}</Link>
        ))}
      </div>
      <Grid cols={3}>
        {tiers.map((t) => (
          <Stat key={t.tier} label={`Tier ${t.tier}`} value={formatRupees(t.toDate)} note={`${t.stores} ${t.stores === 1 ? "store" : "stores"} · ${t.sharePct}%`} />
        ))}
      </Grid>
      <Card>
        <TableWrap>
          <table>
            <thead><tr><th>City</th><th>Tier</th><th>Stores</th><th>Earned to date</th><th>Detail</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.city}>
                  <td><Link href={`/tulsi/locations/${encodeURIComponent(r.city)}`} className="underline">{r.city}</Link></td>
                  <td>Tier {r.tier}</td><td>{r.stores}</td><td>{formatRupees(r.toDate)}</td>
                  <td>{r.rightsPending ? <Badge tone="gold">Rights pending</Badge> : <Badge tone="green">Open</Badge>}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr><td>Total</td><td /><td>{sum(rows.map((r) => r.stores))}</td><td>{formatRupees(cumulativeShare(filtered, AS_OF_YEAR).total)}</td><td /></tr>
            </tfoot>
          </table>
        </TableWrap>
      </Card>
    </>
  );
}
