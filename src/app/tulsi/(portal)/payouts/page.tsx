import { requireTulsiUser } from "@/lib/tulsi/auth";
import { getPayouts } from "@/lib/tulsi/data";
import { AS_OF_YEAR, sum } from "@/lib/tulsi/calc";
import { formatRupees } from "@/lib/tulsi/format";
import { Badge, Card, Grid, PageHeader, Stat, TableWrap } from "../../_components/ui";

export default async function PayoutsPage() {
  await requireTulsiUser();
  const payouts = await getPayouts(AS_OF_YEAR);
  const paid = payouts.filter((p) => p.status === "PAID");
  const due = payouts.filter((p) => p.status === "DUE");
  const q = (list: typeof payouts) => list.map((p) => `Q${p.quarter}`);
  const paidRange = paid.length ? (paid.length > 1 ? `${q(paid)[0]} to ${q(paid)[paid.length - 1]}` : q(paid)[0]) : "None yet";
  return (
    <>
      <PageHeader title="Payouts and statements" subtitle={`Quarterly transfers of your share, year ${AS_OF_YEAR}`} />
      <Grid cols={3}>
        <Stat primary label="Paid this year" value={formatRupees(sum(paid.map((p) => p.amountRupees)))} note={paidRange} />
        <Stat label="Due" value={formatRupees(sum(due.map((p) => p.amountRupees)))} note={q(due).join(", ") || "Nothing due"} />
        <Stat label="This year in total" value={formatRupees(sum(payouts.map((p) => p.amountRupees)))} note="Royalty + signup fees" />
      </Grid>
      <Card title="Quarterly payouts">
        <TableWrap>
          <table>
            <thead><tr><th>Quarter</th><th>Amount</th><th>Status</th><th>Statement</th></tr></thead>
            <tbody>
              {payouts.map((p) => (
                <tr key={p.id}>
                  <td>Q{p.quarter}</td><td>{formatRupees(p.amountRupees)}</td>
                  <td>{p.status === "PAID" ? <Badge tone="green">Paid</Badge> : <Badge tone="red">Due</Badge>}</td>
                  <td>
                    {p.status === "PAID" ? (
                      <a href={`/tulsi/payouts/${p.quarter}/statement`} download className="inline-block rounded-[10px] border border-(--t-dark) px-4 py-1.5 text-[12px] font-bold">Download</a>
                    ) : (
                      "Available after transfer"
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableWrap>
      </Card>
      <Card title="Amounts are gross" className="mt-4">
        <p className="text-[13px]">Tax and any deductions are not included in this sample.</p>
      </Card>
    </>
  );
}
