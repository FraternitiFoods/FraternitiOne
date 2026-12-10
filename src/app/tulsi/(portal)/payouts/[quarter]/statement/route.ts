import { getTulsiUser } from "@/lib/tulsi/auth";
import { getTulsiDb, isTulsiConfigured } from "@/lib/tulsi/db";
import { AS_OF_YEAR } from "@/lib/tulsi/calc";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ quarter: string }> }) {
  if (!isTulsiConfigured()) return new Response("Not configured", { status: 503 });
  if (!(await getTulsiUser())) return new Response(null, { status: 303, headers: { Location: "/tulsi/login" } });
  const { quarter: raw } = await params;
  const quarter = Number(raw);
  if (!Number.isInteger(quarter) || quarter < 1 || quarter > 4) return new Response("Not found", { status: 404 });

  const payout = await getTulsiDb().tulsiPayout.findUnique({ where: { licenceYear_quarter: { licenceYear: AS_OF_YEAR, quarter } } });
  if (!payout || payout.status !== "PAID") return new Response("Not found", { status: 404 });

  const csv = [
    "Licence year,Quarter,Amount (rupees),Status,Note",
    `${payout.licenceYear},Q${payout.quarter},${payout.amountRupees},${payout.status},Gross amount; tax and deductions not included. Sample data.`,
  ].join("\r\n") + "\r\n";
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="tulsi-statement-year${payout.licenceYear}-q${payout.quarter}.csv"`,
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex, nofollow",
    },
  });
}
