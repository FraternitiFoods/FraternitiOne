import "server-only";

import { db } from "@/lib/db";
import { dateFromKey, isValidDateKey, keyFromDbDate, todayKey } from "./dates";
import { entryWithTicks, toEntryLite } from "./db-read";
import { buildTokenDay, buildTrackerDay, tokenDays, type TrackerDay } from "./token-calc";

export async function getTokenPage(dayParam: string | undefined) {
  const today = todayKey();
  const day = dayParam && isValidDateKey(dayParam) ? dayParam : today;

  const [dayRows, tokened, sites, proofs, pcDays] = await Promise.all([
    db.siteExpEntry.findMany({ where: { tokenDate: dateFromKey(day), payType: { not: null }, deletedAt: null }, include: entryWithTicks }),
    // every day that has a token (for the tracker); only light columns
    db.siteExpEntry.findMany({ where: { payType: { not: null }, tokenDate: { not: null }, deletedAt: null }, include: entryWithTicks, orderBy: { tokenDate: "desc" }, take: 3000 }),
    db.siteExpSite.findMany({ select: { id: true, name: true } }),
    db.siteExpTokenProof.findMany({ where: { removedAt: null }, orderBy: { uploadedAt: "asc" } }),
    db.siteExpTokenDay.findMany(),
  ]);
  const names = new Map(sites.map((s) => [s.id, s.name]));
  const siteName = (id: string | null) => (id ? names.get(id) ?? "-" : "Contractor advance");
  const entries = dayRows.map(toEntryLite);
  const tokenDay = buildTokenDay(entries, day, (id) => siteName(id));

  const proofKey = (d: string, key: string) => `${d}|${key}`;
  const proofSet = new Map<string, { id: string; fileName: string }[]>();
  for (const p of proofs) {
    const k = proofKey(keyFromDbDate(p.day), p.rowKey);
    const list = proofSet.get(k) ?? [];
    list.push({ id: p.id, fileName: p.fileName });
    proofSet.set(k, list);
  }

  const all = tokened.map(toEntryLite);
  const days = tokenDays(all).slice(0, 30);
  const pc = new Map(pcDays.map((p) => [keyFromDbDate(p.day), p]));
  const tracker: (TrackerDay & { pcChecked: boolean })[] = days.map((d) => {
    const t = buildTrackerDay(buildTokenDay(all, d, (id) => siteName(id)), (rowKey) => (proofSet.get(proofKey(d, rowKey))?.length ?? 0) > 0);
    return { ...t, pcChecked: pc.get(d)?.pcChecked ?? false };
  });

  // rows without a pay type but with a token date are not on the token - tell the page how many (never dropped silently)
  const noType = await db.siteExpEntry.count({ where: { tokenDate: dateFromKey(day), payType: null, deletedAt: null } });

  return {
    day,
    today,
    token: tokenDay,
    proofs: Object.fromEntries([...proofSet.entries()].filter(([k]) => k.startsWith(`${day}|`)).map(([k, v]) => [k.slice(day.length + 1), v])),
    tracker,
    pcChecked: pc.get(day)?.pcChecked ?? false,
    noType,
  };
}

export type TokenPageData = Awaited<ReturnType<typeof getTokenPage>>;
