"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { canUseAttendance } from "@/lib/attendance/access";
import * as store from "@/lib/attendance/worker-store";
import type { Mark } from "@/lib/attendance/workers";

export type { Result as WorkerResult } from "@/lib/attendance/worker-store";

/** Thin wrappers: login + role check here, every other rule (site assignment, dates, duplicates) in worker-store. */
async function run(fn: (actor: Awaited<ReturnType<typeof requireUser>>) => Promise<store.Result>): Promise<store.Result> {
  try {
    const user = await requireUser();
    if (!canUseAttendance(user)) return { ok: false, error: "Aapko ye karne ki permission nahi hai." };
    const result = await fn(user);
    if (result.ok) revalidatePath("/attendance", "layout");
    return result;
  } catch (e) {
    console.error("[attendance workers]", e);
    return { ok: false, error: "Kuch gadbad hui. Dobara try karo." };
  }
}

export async function addWorkerAction(siteId: string, raw: unknown) {
  return run((u) => store.addWorker(u, siteId, raw));
}
export async function updateWorkerAction(workerId: string, raw: unknown) {
  return run((u) => store.updateWorker(u, workerId, raw));
}
export async function setWorkerActiveAction(workerId: string, active: boolean) {
  return run((u) => store.setWorkerActive(u, workerId, active));
}
export async function markWorkerAction(workerId: string, dateKey: string, status: Mark | null) {
  return run((u) => store.markWorker(u, workerId, dateKey, status));
}
export async function markAllPresentAction(siteId: string, dateKey: string) {
  return run((u) => store.markAllPresent(u, siteId, dateKey));
}
