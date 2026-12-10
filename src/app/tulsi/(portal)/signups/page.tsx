import { requireTulsiUser } from "@/lib/tulsi/auth";
import { getStores } from "@/lib/tulsi/data";
import { AS_OF_YEAR, OPENING_FEE, cumulativeShare, openStores, yearShare } from "@/lib/tulsi/calc";
import { formatRupees } from "@/lib/tulsi/format";
import { Badge, Card, Grid, PageHeader, Stat, TableWrap } from "../../_components/ui";

export default async function SignupsPage() {
  await requireTulsiUser();
  const stores = await getStores();
  const open = openStores(stores);
  const thisYear = open
    .filter((s) => s.openYear === AS_OF_YEAR)
    .sort((a, b) => (a.signupOrder ?? 999) - (b.signupOrder ?? 999));
  const prevCount = open.filter((s) => s.openYear === AS_OF_YEAR - 1).length;
  return (
    <>
      <PageHeader title="New signups" subtitle="Each new store pays a ₹30 L opening fee; your share is ₹1.5 L" />
      <Grid cols={3}>
        <Stat primary label="New stores this year" value={String(thisYear.length)} note={`Year ${AS_OF_YEAR - 1} had ${prevCount}`} />
        <Stat label="Your signup fees" value={formatRupees(yearShare(open, AS_OF_YEAR).fee)} note="This year" />
        <Stat label="All signup fees to date" value={formatRupees(cumulativeShare(open, AS_OF_YEAR).fee)} note={`${open.length} stores`} />
      </Grid>
      <Card title="Stores signed this year">
        <TableWrap>
          <table>
            <thead><tr><th>Area</th><th>City</th><th>Tier</th><th>Your fee</th><th>Status</th></tr></thead>
            <tbody>
              {thisYear.map((s) => (
                <tr key={s.id}>
                  <td>{s.area}</td><td>{s.city}</td><td>Tier {s.tier}</td><td>{formatRupees(OPENING_FEE)}</td>
                  <td>{s.held ? <Badge tone="gold">Rights pending</Badge> : <Badge tone="green">Received</Badge>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableWrap>
      </Card>
    </>
  );
}
