import Link from "next/link";
import { notFound } from "next/navigation";
import { requireTulsiUser } from "@/lib/tulsi/auth";
import { getStores } from "@/lib/tulsi/data";
import { AS_OF_YEAR, FIRST_RENEWAL, ROYALTY_FULL_YEAR, cumulativeShare, nextRenewalYear, storeShare } from "@/lib/tulsi/calc";
import { formatLakhPlain, formatRupees } from "@/lib/tulsi/format";
import { Badge, Bar, Card, Grid, PageHeader, Stat, TableWrap } from "../../../_components/ui";

export default async function StorePage({ params }: { params: Promise<{ id: string }> }) {
  await requireTulsiUser();
  const { id } = await params;
  const store = (await getStores()).find((s) => s.id === id);
  if (!store || store.openYear > AS_OF_YEAR) notFound();

  const total = cumulativeShare([store], AS_OF_YEAR);
  const years = Array.from({ length: AS_OF_YEAR - store.openYear + 1 }, (_, i) => ({ year: store.openYear + i, ...storeShare(store.openYear, store.openYear + i) }));
  const renewal = nextRenewalYear(store.openYear);
  const yearsOpen = AS_OF_YEAR - store.openYear + 1;
  const dash = (n: number) => (n === 0 ? "–" : `₹${formatLakhPlain(n)}`);
  return (
    <>
      <PageHeader title={`${store.area}, ${store.city}`} subtitle={`Tier ${store.tier} · Opened in year ${store.openYear}`} />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Link href="/tulsi/locations" className="rounded-[10px] border border-(--t-green) bg-(--t-card) px-4 py-2 text-[13px] font-bold">Back to locations</Link>
        {store.held && <Badge tone="gold">Rights pending</Badge>}
      </div>
      <Grid cols={4}>
        <Stat primary label="Earned from this store" value={formatRupees(total.total)} note={`Years ${store.openYear}–${AS_OF_YEAR}`} />
        <Stat label="Signup fee" value={formatRupees(total.fee)} note={`Year ${store.openYear}`} />
        <Stat label="Royalty to date" value={formatRupees(total.royalty)} note={`${formatRupees(ROYALTY_FULL_YEAR)} per full year`} />
        <Stat label="Next renewal" value={renewal ? `Year ${renewal}` : "None"} note={renewal ? `Your share ${formatRupees(FIRST_RENEWAL)}` : undefined} />
      </Grid>
      <div className="grid grid-cols-1 gap-3 md:gap-4 lg:grid-cols-[1.6fr_1fr]">
        <Card title="Year-wise (₹ lakh)">
          <TableWrap>
            <table>
              <thead><tr><th>Year</th><th>Signup fee</th><th>Royalty</th><th>Total</th></tr></thead>
              <tbody>
                {years.map((y) => (
                  <tr key={y.year}><td>Year {y.year}</td><td>{dash(y.fee)}</td><td>{dash(y.royalty)}</td><td>{dash(y.total)}</td></tr>
                ))}
              </tbody>
              <tfoot><tr><td>Total</td><td>₹{formatLakhPlain(total.fee)}</td><td>₹{formatLakhPlain(total.royalty)}</td><td>₹{formatLakhPlain(total.total)}</td></tr></tfoot>
            </table>
          </TableWrap>
        </Card>
        <Card title="Store facts">
          <div className="flex flex-col gap-4 text-[12px]">
            <div>
              <div className="mb-1 flex justify-between"><span>Monthly sales (assumed)</span><b>₹30 L</b></div>
              <Bar pct={100} />
            </div>
            <div>
              <div className="mb-1 flex justify-between"><span>Licence term used</span><b>{yearsOpen} of 9 years</b></div>
              <Bar pct={(yearsOpen / 9) * 100} color="var(--t-rust)" />
            </div>
          </div>
        </Card>
      </div>
    </>
  );
}
