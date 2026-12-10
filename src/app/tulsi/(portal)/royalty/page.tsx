import { requireTulsiUser } from "@/lib/tulsi/auth";
import { getStores } from "@/lib/tulsi/data";
import { AS_OF_YEAR, PER_MONTH_AT_30L, openStores, yearShare } from "@/lib/tulsi/calc";
import { formatRupees, formatRupeesFull } from "@/lib/tulsi/format";
import { cityRows } from "@/lib/tulsi/report";
import { Badge, Card, Grid, PageHeader, Stat, TableWrap } from "../../_components/ui";

export default async function RoyaltyPage() {
  await requireTulsiUser();
  const stores = await getStores();
  const open = openStores(stores);
  const rows = cityRows(stores);
  const total = yearShare(open, AS_OF_YEAR).royalty;
  const prev = yearShare(open, AS_OF_YEAR - 1).royalty;
  return (
    <>
      <PageHeader title="Royalty income" subtitle="6% of eligible net sales → 50% master pool → your 5% of collections" />
      <Grid cols={3}>
        <Stat primary label="Royalty this year" value={formatRupees(total)} note={`Up from ${formatRupees(prev)} in year ${AS_OF_YEAR - 1}`} />
        <Stat label="Per store, full month" value={formatRupeesFull(PER_MONTH_AT_30L)} note="At ₹30 L monthly sales" />
        <Stat label="Stores paying" value={String(open.length)} note={`Across ${rows.length} cities`} />
      </Grid>
      <Card title="Royalty by city, this year">
        <TableWrap>
          <table>
            <thead><tr><th>City</th><th>Stores</th><th>Your royalty</th><th>Share of total</th><th>Status</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.city}>
                  <td>{r.city}</td><td>{r.stores}</td><td>{formatRupees(r.royaltyThisYear)}</td>
                  <td>{((Math.round((r.royaltyThisYear * 1000) / total)) / 10).toFixed(1)}%</td>
                  <td>{r.rightsPending ? <Badge tone="gold">Rights pending</Badge> : <Badge tone="green">Open</Badge>}</td>
                </tr>
              ))}
            </tbody>
            <tfoot><tr><td>Total</td><td>{open.length}</td><td>{formatRupees(total)}</td><td>100%</td><td /></tr></tfoot>
          </table>
        </TableWrap>
      </Card>
    </>
  );
}
