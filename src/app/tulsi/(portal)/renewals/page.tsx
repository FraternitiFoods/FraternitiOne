import { requireTulsiUser } from "@/lib/tulsi/auth";
import { getStores } from "@/lib/tulsi/data";
import { FIRST_RENEWAL, renewalRows, openStores, sum } from "@/lib/tulsi/calc";
import { formatRupees } from "@/lib/tulsi/format";
import { renewalSchedule } from "@/lib/tulsi/report";
import { Badge, Card, Grid, PageHeader, Stat, TableWrap } from "../../_components/ui";

export default async function RenewalsPage() {
  await requireTulsiUser();
  const stores = await getStores();
  const open = openStores(stores);
  const rows = renewalRows(open);
  const schedule = renewalSchedule(stores);
  const firstYears = schedule.filter((r) => r.kind === "First").map((r) => r.year);
  const secondYears = schedule.filter((r) => r.kind === "Second").map((r) => r.year);
  const range = (y: number[]) => (y.length ? `${Math.min(...y)}–${Math.max(...y)}` : "");
  return (
    <>
      <PageHeader title="Renewals" subtitle="First renewal 9 years after opening (₹50 L), second after 18 years (₹75 L)" />
      <Grid cols={3}>
        <Stat primary label="Received so far" value={formatRupees(0)} note={`None due before year ${Math.min(...firstYears)}`} />
        <Stat label="Expected, first renewals" value={formatRupees(sum(rows.map((r) => r.firstAmount)))} note={`${open.length} stores × ${formatRupees(FIRST_RENEWAL)}, years ${range(firstYears)}`} />
        <Stat label="Expected, second renewals" value={formatRupees(sum(rows.map((r) => r.secondAmount)))} note={`${rows.filter((r) => r.secondYear).length} stores, years ${range(secondYears)}`} />
      </Grid>
      <div className="grid grid-cols-1 gap-3 md:gap-4 lg:grid-cols-[1.6fr_1fr]">
        <Card title="Upcoming schedule">
          <TableWrap>
            <table>
              <thead><tr><th>Licence year</th><th>Renewal</th><th>Stores</th><th>Your share</th><th>Status</th></tr></thead>
              <tbody>
                {schedule.map((r) => (
                  <tr key={`${r.kind}${r.year}`}>
                    <td>Year {r.year}</td><td>{r.kind}</td><td>{r.stores}</td><td>{formatRupees(r.amount)}</td>
                    <td><Badge tone="gold">{r.status}</Badge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableWrap>
        </Card>
        <Card title="Remember">
          <p className="text-[13px]">Expected amounts assume every store renews and pays in full. A store that closes or does not renew pays nothing.</p>
        </Card>
      </div>
    </>
  );
}
