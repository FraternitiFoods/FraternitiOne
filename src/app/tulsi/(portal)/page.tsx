import Link from "next/link";
import { requireTulsiUser } from "@/lib/tulsi/auth";
import { getPayouts, getStores } from "@/lib/tulsi/data";
import { AS_OF_YEAR, cumulativeShare, nextRenewalYear, openStores, yearShare } from "@/lib/tulsi/calc";
import { formatRupees, wholeLakhHalfEven } from "@/lib/tulsi/format";
import { dashboardYears, tierSummary } from "@/lib/tulsi/report";
import { Bar, Badge, Card, Grid, PageHeader, Stat } from "../_components/ui";

const TIER_COLORS = ["var(--t-green)", "var(--t-rust)", "var(--t-gold)"];

export default async function DashboardPage() {
  await requireTulsiUser();
  const [stores, payouts] = await Promise.all([getStores(), getPayouts()]);
  const open = openStores(stores);
  const toDate = cumulativeShare(open, AS_OF_YEAR).total;
  const thisYear = yearShare(open, AS_OF_YEAR);
  const years = dashboardYears(stores);
  const tiers = tierSummary(stores);
  const maxYear = Math.max(...years.map((y) => y.total));
  const maxTier = Math.max(...tiers.map((t) => t.thisYear));
  const recoveredYear = years.reduce<{ run: number; year: number | null }>(
    (acc, y) => (acc.year === null && acc.run + y.total >= 10_000_000 ? { run: acc.run + y.total, year: y.year } : { run: acc.run + y.total, year: acc.year }),
    { run: 0, year: null },
  ).year;
  const firstRenewal = Math.min(...open.map((s) => nextRenewalYear(s.openYear) ?? Infinity));
  const due = payouts.find((p) => p.status === "DUE");
  const heldCount = open.filter((s) => s.held).length;
  const newStores = open.filter((s) => s.openYear === AS_OF_YEAR).length;

  return (
    <>
      <PageHeader title="Your earnings" subtitle="Participant share = 5% of fees and royalties collected" />
      <Grid cols={4}>
        <Stat primary label="Total earned to date" value={formatRupees(toDate)} note={recoveredYear ? `₹1 Cr contribution recovered in year ${recoveredYear}` : undefined} />
        <Stat label="Royalty this year" value={formatRupees(thisYear.royalty)} note={`${Math.round((thisYear.royalty / thisYear.total) * 100)}% of this year`} />
        <Stat label="New signup fees" value={formatRupees(thisYear.fee)} note={`${newStores} new stores × ₹1.5 L`} />
        <Stat label="Renewals this year" value={formatRupees(thisYear.firstRenewal + thisYear.secondRenewal)} note={Number.isFinite(firstRenewal) ? `First renewal due in year ${firstRenewal}` : undefined} />
      </Grid>

      <div className="mb-4 grid grid-cols-1 gap-3 md:gap-4 lg:grid-cols-[1.6fr_1fr]">
        <Card title="Earnings by year (₹ lakh)">
          <div className="mb-3 flex gap-4 text-[11px]">
            <span className="flex items-center gap-1.5"><i className="inline-block h-2.5 w-2.5 bg-(--t-green)" />Royalty</span>
            <span className="flex items-center gap-1.5"><i className="inline-block h-2.5 w-2.5 bg-(--t-rust)" />New signups</span>
          </div>
          <div className="flex h-[220px] items-end justify-around gap-2">
            {years.map((y) => (
              <div key={y.year} className="flex h-full flex-1 flex-col items-center justify-end">
                <span className="mb-1 text-[11px]">{wholeLakhHalfEven(y.total)}</span>
                <div className="flex w-full max-w-[64px] flex-col-reverse" style={{ height: `${(y.total / maxYear) * 82}%` }}>
                  <div className="bg-(--t-green)" style={{ height: `${(y.royalty / y.total) * 100}%` }} />
                  <div className="bg-(--t-rust)" style={{ height: `${(y.signups / y.total) * 100}%` }} />
                </div>
                <span className="mt-2 text-[11px] text-[#4b5a4f]">Year {y.year}</span>
              </div>
            ))}
          </div>
        </Card>
        <Card title="Where it comes from">
          <div className="flex flex-col gap-3.5">
            {tiers.map((t, i) => (
              <div key={t.tier}>
                <div className="mb-1 flex justify-between text-[12px]">
                  <span>Tier {t.tier} · {t.stores} {t.stores === 1 ? "store" : "stores"}</span>
                  <b>{formatRupees(t.thisYear)}</b>
                </div>
                <Bar pct={(t.thisYear / maxTier) * 100} color={TIER_COLORS[i]} />
              </div>
            ))}
          </div>
          <p className="mt-3 text-[11px] text-[#5b665e]">This year, royalty plus signup fees.</p>
          <Link href="/tulsi/locations" className="mt-3 inline-block rounded-[10px] border border-(--t-green) px-4 py-2 text-[13px] font-bold">View locations</Link>
        </Card>
      </div>

      <Card title="Needs attention">
        <div className="flex flex-col gap-2 text-[13px]">
          {heldCount > 0 && (
            <p><Badge tone="gold">Rights pending</Badge> <span className="ml-1">Pune-region stores are not cleared yet. Their income in this view is projected.</span></p>
          )}
          {due && <p><Badge tone="red">Payout due</Badge> <span className="ml-1">Q{due.quarter} payout of {formatRupees(due.amountRupees)} is awaiting transfer.</span></p>}
          {heldCount === 0 && !due && <p>Nothing needs your attention.</p>}
        </div>
      </Card>
    </>
  );
}
