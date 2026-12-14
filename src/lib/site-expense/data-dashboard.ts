import "server-only";

import { db } from "@/lib/db";
import { categoryTable, dailySeries, formActivity, silentSites, topByOutstanding, type CategoryAgg } from "./dashboard-calc";
import { addDaysKey, keyFromDbDate, todayKey } from "./dates";
import { listCategories, num } from "./db-read";
import { toEntryView } from "./data-ledger";
import { fromPaise, toPaise } from "./money";
import { entryWithTicks } from "./db-read";

const FORM_SOURCES = ["SITE_FORM", "VENDOR_FORM", "OFFICE_FORM", "PETTY_FORM"] as const;
const LIVE = { deletedAt: null, isAdvance: false, siteId: { not: null } } as const;

const viewInclude = {
  ...entryWithTicks,
  site: { select: { name: true } },
  contract: { select: { label: true } },
  proofs: { where: { removedAt: null }, select: { id: true, fileName: true } },
  stockOut: { select: { id: true } },
} as const;

export async function getDashboard(selectedSiteId: string | null) {
  const today = todayKey();
  const since = new Date(`${addDaysKey(today, -35)}T00:00:00.000Z`);
  const [sites, cats, totals, perSite, lastBySite, formRows, errors, warnings, payers, modes, catAgg, latest] = await Promise.all([
    db.siteExpSite.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
    listCategories(),
    db.siteExpEntry.aggregate({ where: LIVE, _sum: { amountPaid: true, amountReceived: true }, _count: true }),
    db.siteExpEntry.groupBy({ by: ["siteId"], where: LIVE, _sum: { amountPaid: true, amountReceived: true }, _count: true }),
    db.siteExpEntry.groupBy({ by: ["siteId"], where: LIVE, _max: { date: true } }),
    db.siteExpEntry.findMany({
      where: { ...LIVE, source: { in: [...FORM_SOURCES] }, createdAt: { gte: since } },
      select: { createdAt: true, amountPaid: true, taxInvoice: true },
    }),
    db.siteExpFormSubmission.count({ where: { status: "ERROR" } }),
    db.siteExpFormSubmission.count({ where: { status: "PROCESSED", warning: { not: null } } }),
    db.siteExpEntry.groupBy({ by: ["payer"], where: { ...LIVE, payer: { not: null } }, _sum: { amountPaid: true } }),
    db.siteExpEntry.groupBy({ by: ["mode"], where: { ...LIVE, mode: { not: null } }, _sum: { amountPaid: true } }),
    db.siteExpEntry.groupBy({ by: ["categoryId", "categoryText"], where: LIVE, _sum: { amountPaid: true, amountReceived: true }, _count: true }),
    db.siteExpEntry.findMany({ where: { deletedAt: null }, include: viewInclude, orderBy: { createdAt: "desc" }, take: 15 }),
  ]);
  const noTaxAll = await db.siteExpEntry.count({ where: { ...LIVE, source: { in: [...FORM_SOURCES] }, taxInvoice: false } });

  const siteName = new Map(sites.map((s) => [s.id, s.name]));
  const lastMap = new Map(lastBySite.map((x) => [x.siteId, x._max.date ? keyFromDbDate(x._max.date) : null]));
  const siteTotals = sites.map((s) => {
    const t = perSite.find((p) => p.siteId === s.id);
    return { id: s.id, name: s.name, paid: num(t?._sum.amountPaid), received: num(t?._sum.amountReceived), entries: t?._count ?? 0, lastEntryDate: lastMap.get(s.id) ?? null };
  });

  const stamps = formRows.map((r) => ({ createdAt: r.createdAt, amountPaid: num(r.amountPaid), taxInvoice: r.taxInvoice }));
  const activity = { ...formActivity(stamps, today), noTaxInvoice: noTaxAll };
  const allAgg: CategoryAgg[] = catAgg.map((c) => ({ categoryId: c.categoryId, categoryText: c.categoryText, paid: num(c._sum.amountPaid), received: num(c._sum.amountReceived), count: c._count }));
  const catRefs = cats.map((c) => ({ id: c.id, name: c.name, groupName: c.groupName }));

  let selected: null | {
    site: { id: string; name: string };
    paid: number; received: number; left: number; entries: number; lastEntryDate: string | null; formAmount: number;
    categories: ReturnType<typeof categoryTable>;
    latest: ReturnType<typeof toEntryView>[];
  } = null;
  if (selectedSiteId && siteName.has(selectedSiteId)) {
    const [siteCat, siteForm, siteLatest] = await Promise.all([
      db.siteExpEntry.groupBy({ by: ["categoryId", "categoryText"], where: { ...LIVE, siteId: selectedSiteId }, _sum: { amountPaid: true, amountReceived: true }, _count: true }),
      db.siteExpEntry.aggregate({ where: { ...LIVE, siteId: selectedSiteId, source: { in: [...FORM_SOURCES] } }, _sum: { amountPaid: true } }),
      db.siteExpEntry.findMany({ where: { deletedAt: null, siteId: selectedSiteId }, include: viewInclude, orderBy: [{ date: "desc" }, { createdAt: "desc" }], take: 10 }),
    ]);
    const st = siteTotals.find((s) => s.id === selectedSiteId)!;
    selected = {
      site: { id: st.id, name: st.name },
      paid: st.paid, received: st.received, left: fromPaise(toPaise(st.paid) - toPaise(st.received)), entries: st.entries, lastEntryDate: st.lastEntryDate,
      formAmount: num(siteForm._sum.amountPaid),
      categories: categoryTable(siteCat.map((c) => ({ categoryId: c.categoryId, categoryText: c.categoryText, paid: num(c._sum.amountPaid), received: num(c._sum.amountReceived), count: c._count })), catRefs),
      latest: siteLatest.map((r) => toEntryView(r as never)),
    };
  }

  const paid = num(totals._sum.amountPaid);
  const received = num(totals._sum.amountReceived);
  return {
    today,
    sites: sites.map((s) => ({ id: s.id, name: s.name })),
    siteCount: sites.length,
    paid,
    received,
    outstanding: fromPaise(toPaise(paid) - toPaise(received)),
    activity,
    last7Count: activity.last7Count,
    routingErrors: errors,
    warnings,
    silent: silentSites(siteTotals, today).map((s) => ({ id: s.id, name: s.name, lastEntryDate: s.lastEntryDate as string })),
    top10: topByOutstanding(siteTotals, 10),
    series: dailySeries(stamps, today, 14),
    categories: categoryTable(allAgg, catRefs),
    payers: payers.map((p) => ({ name: p.payer ?? "-", amount: num(p._sum.amountPaid) })).sort((a, b) => b.amount - a.amount),
    modes: modes.map((m) => ({ name: m.mode ?? "-", amount: num(m._sum.amountPaid) })).sort((a, b) => b.amount - a.amount),
    latest: latest.map((r) => toEntryView(r as never)),
    selected,
  };
}

export type DashboardData = Awaited<ReturnType<typeof getDashboard>>;
