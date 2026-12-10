import Link from "next/link";
import { notFound } from "next/navigation";
import { requireTulsiUser } from "@/lib/tulsi/auth";
import { getStores } from "@/lib/tulsi/data";
import { AS_OF_YEAR, cumulativeShare, openStores } from "@/lib/tulsi/calc";
import { formatRupees } from "@/lib/tulsi/format";
import { Badge, Card, PageHeader, TableWrap } from "../../../_components/ui";

export default async function CityPage({ params }: { params: Promise<{ city: string }> }) {
  await requireTulsiUser();
  const { city: raw } = await params;
  let city = raw;
  try { city = decodeURIComponent(raw); } catch { /* keep raw */ }
  const list = openStores(await getStores()).filter((s) => s.city === city);
  if (list.length === 0) notFound();
  return (
    <>
      <PageHeader title={city} subtitle={`${list.length} ${list.length === 1 ? "store" : "stores"} · earned to date, years 1–${AS_OF_YEAR}`} />
      <Link href="/tulsi/locations" className="mb-4 inline-block rounded-[10px] border border-(--t-green) bg-(--t-card) px-4 py-2 text-[13px] font-bold">Back to locations</Link>
      <Card>
        <TableWrap>
          <table>
            <thead><tr><th>Area</th><th>Tier</th><th>Opened</th><th>Earned to date</th><th>Detail</th></tr></thead>
            <tbody>
              {list.map((s) => (
                <tr key={s.id}>
                  <td><Link href={`/tulsi/stores/${s.id}`} className="underline">{s.area}</Link></td>
                  <td>Tier {s.tier}</td><td>Year {s.openYear}</td><td>{formatRupees(cumulativeShare([s], AS_OF_YEAR).total)}</td>
                  <td>{s.held ? <Badge tone="gold">Rights pending</Badge> : <Badge tone="green">Open</Badge>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableWrap>
      </Card>
    </>
  );
}
