import "server-only";

import type { OfferLetter } from "@prisma/client";
import { db } from "@/lib/db";
import { dateToIso } from "./dates";
import type { OfferLetterData } from "./types";

export const PAGE_SIZE = 25;

export function rowToLetterData(row: OfferLetter): OfferLetterData {
  return {
    letterDate: dateToIso(row.letterDate),
    fullName: row.fullName,
    positionType: row.positionType,
    positionName: row.positionName,
    city: row.city,
    reportingDate: dateToIso(row.reportingDate),
    acceptBy: dateToIso(row.acceptBy),
    salary: row.salary,
    company: row.company,
    footerAddress: row.footerAddress,
    reportingTo: row.reportingTo,
  };
}

export type OfferLetterSent = { at: string; to: string; by: string };

export type OfferLetterListRow = {
  id: string;
  data: OfferLetterData;
  createdByName: string;
  createdAt: string;
  sent: OfferLetterSent | null;
};

function rowSent(r: OfferLetter): OfferLetterSent | null {
  return r.sentAt ? { at: r.sentAt.toISOString(), to: r.sentTo ?? "", by: r.sentByName ?? "" } : null;
}

export async function listOfferLetters(q: string, page: number) {
  const where = q ? { fullName: { contains: q, mode: "insensitive" as const } } : {};
  const [total, rows] = await Promise.all([
    db.offerLetter.count({ where }),
    db.offerLetter.findMany({ where, orderBy: { createdAt: "desc" }, skip: (page - 1) * PAGE_SIZE, take: PAGE_SIZE }),
  ]);
  const list: OfferLetterListRow[] = rows.map((r) => ({
    id: r.id,
    data: rowToLetterData(r),
    createdByName: r.createdByName,
    createdAt: r.createdAt.toISOString(),
    sent: rowSent(r),
  }));
  return { total, rows: list, pageCount: Math.max(1, Math.ceil(total / PAGE_SIZE)) };
}

export async function getOfferLetter(id: string): Promise<{ data: OfferLetterData; sent: OfferLetterSent | null } | null> {
  const row = await db.offerLetter.findUnique({ where: { id } });
  return row ? { data: rowToLetterData(row), sent: rowSent(row) } : null;
}

/** Company + address pairs from saved letters, most recently used first (so picking a company fills its LAST address). */
export async function getCompanySuggestions(): Promise<{ company: string; address: string }[]> {
  const rows = await db.offerLetter.findMany({
    select: { company: true, footerAddress: true },
    orderBy: { updatedAt: "desc" },
    take: 300,
  });
  const seen = new Set<string>();
  const out: { company: string; address: string }[] = [];
  for (const r of rows) {
    const key = `${r.company}\u0000${r.footerAddress}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ company: r.company, address: r.footerAddress });
  }
  return out;
}
