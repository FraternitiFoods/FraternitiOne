import "server-only";

import { db } from "@/lib/db";
import { keyFromDbDate } from "./dates";
import { num } from "./db-read";

export async function getHealthPage() {
  const [problems, warned, recent, petty, sites] = await Promise.all([
    db.siteExpFormSubmission.findMany({ where: { status: "ERROR" }, orderBy: { receivedAt: "desc" }, take: 100 }),
    db.siteExpFormSubmission.findMany({ where: { status: "PROCESSED", warning: { not: null } }, orderBy: { receivedAt: "desc" }, take: 100 }),
    db.siteExpFormSubmission.findMany({ orderBy: { receivedAt: "desc" }, take: 20, select: { id: true, form: true, status: true, receivedAt: true, warning: true, error: true } }),
    db.siteExpPettyOffice.findMany({ orderBy: { date: "desc" }, take: 50 }),
    db.siteExpSite.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);
  const summ = (p: unknown) => {
    const f = ((p as { fields?: Record<string, unknown> })?.fields ?? {}) as Record<string, unknown>;
    return String(f.site ?? f.siteOrOffice ?? f.contractorSite ?? (Array.isArray(f.deliverySites) ? f.deliverySites.join(", ") : "") ?? "");
  };
  const who = (p: unknown) => {
    const f = ((p as { fields?: Record<string, unknown> })?.fields ?? {}) as Record<string, unknown>;
    return String(f.name ?? f.filledBy ?? "");
  };
  return {
    sites,
    problems: problems.map((s) => ({ id: s.id, form: s.form, error: s.error ?? "", receivedAt: s.receivedAt.toISOString(), attempts: s.attempts, site: summ(s.payload), by: who(s.payload) })),
    warnings: warned.map((s) => ({ id: s.id, form: s.form, warning: s.warning ?? "", receivedAt: s.receivedAt.toISOString(), site: summ(s.payload), by: who(s.payload) })),
    recent: recent.map((s) => ({ id: s.id, form: s.form, status: s.status, receivedAt: s.receivedAt.toISOString() })),
    petty: petty.map((p) => ({ id: p.id, date: keyFromDbDate(p.date), name: p.name, head: p.head, purpose: p.purpose, amount: num(p.amount), mode: p.mode, billNo: p.billNo })),
  };
}
export type HealthPageData = Awaited<ReturnType<typeof getHealthPage>>;
