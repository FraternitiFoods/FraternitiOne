import { requireTulsiUser } from "@/lib/tulsi/auth";
import { getScenarios, getStores } from "@/lib/tulsi/data";
import { AS_OF_YEAR, yearlyTotals } from "@/lib/tulsi/calc";
import { formatRupees, wholeLakhHalfEven } from "@/lib/tulsi/format";
import { Card, PageHeader } from "../../_components/ui";

export default async function ProjectionsPage() {
  await requireTulsiUser();
  const [stores, scenarios] = await Promise.all([getStores(), getScenarios()]);
  const totals = yearlyTotals(stores); // projections use all 100 stores
  const max = Math.max(...totals);
  const base = Math.max(...scenarios.map((s) => s.totalRupees), 1);
  return (
    <>
      <PageHeader title="20-year projection" subtitle="Planning figures from the model, not a guarantee" />
      <Card title="Your share by licence year (₹ lakh)" className="mb-4">
        <div className="mb-3 flex gap-4 text-[11px]">
          <span className="flex items-center gap-1.5"><i className="inline-block h-2.5 w-2.5 bg-(--t-green)" />So far</span>
          <span className="flex items-center gap-1.5"><i className="inline-block h-2.5 w-2.5 bg-[#adbfb3]" />Projected</span>
        </div>
        <div className="flex h-[260px] items-end gap-[3px] md:gap-2">
          {totals.map((t, i) => (
            <div key={i} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end">
              <span className="mb-1 text-[9px] md:text-[13px]">{wholeLakhHalfEven(t)}</span>
              <div className="w-full rounded-t-sm" style={{ height: `${(t / max) * 82}%`, background: i + 1 <= AS_OF_YEAR ? "var(--t-green)" : "#adbfb3" }} />
              <span className="mt-2 text-[9px] text-[#4b5a4f] md:text-[13px]">{i + 1}</span>
            </div>
          ))}
        </div>
      </Card>
      <Card title="Compare scenarios, 20-year total">
        <div className="flex flex-col gap-3.5">
          {scenarios.map((s, i) => (
            <div key={s.id}>
              <div className="mb-1 flex justify-between text-[12px]"><span>{s.label}</span><b>{formatRupees(s.totalRupees)}</b></div>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-(--t-track)">
                <div className="h-full rounded-full" style={{ width: `${(s.totalRupees / base) * 100}%`, background: s.isStress ? "var(--t-rust)" : i === 0 ? "var(--t-green)" : "#7e9e87" }} />
              </div>
            </div>
          ))}
        </div>
      </Card>
    </>
  );
}
