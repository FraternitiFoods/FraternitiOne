import { z } from "zod";
import { istDateKey } from "./rules";

/** Worker roster + daily marks rules (docs/attendance-plan.md section 8). Pure and client-safe. */

export const TRADES = [
  { value: "mistri", hi: "मिस्त्री", en: "Mistri" },
  { value: "painter", hi: "पेंटर", en: "Painter" },
  { value: "electrician", hi: "इलेक्ट्रीशियन", en: "Electrician" },
  { value: "helper", hi: "हेल्पर", en: "Helper" },
  { value: "other", hi: "अन्य", en: "Other" },
] as const;

export type Trade = (typeof TRADES)[number]["value"];
export type Mark = "PRESENT" | "HALF" | "ABSENT";

const tradeValues = TRADES.map((t) => t.value) as [Trade, ...Trade[]];

const WorkerSchema = z.object({
  name: z.string().trim().min(1, "Naam likho.").max(60, "Naam bahut lamba hai."),
  trade: z.enum(tradeValues, { message: "Kaam (trade) chuno." }),
  contractor: z
    .string()
    .trim()
    .max(60, "Contractor ka naam bahut lamba hai.")
    .optional()
    .transform((v) => (v ? v : null)),
});

export type WorkerInput = z.infer<typeof WorkerSchema>;

export function parseWorkerInput(raw: unknown): { ok: true; data: WorkerInput } | { ok: false; error: string } {
  const parsed = WorkerSchema.safeParse(raw);
  return parsed.success ? { ok: true, data: parsed.data } : { ok: false, error: parsed.error.issues[0]?.message ?? "Galat input." };
}

/** Same person typed twice at one site (case and spacing ignored). */
export function sameWorker(a: { name: string; trade: string }, b: { name: string; trade: string }): boolean {
  const norm = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();
  return norm(a.name) === norm(b.name) && a.trade === b.trade;
}

export function isMark(v: unknown): v is Mark {
  return v === "PRESENT" || v === "HALF" || v === "ABSENT";
}

/** Supervisors may edit today and yesterday (IST) only; Admin any date. */
export function editableDateKeys(now: Date): { today: string; yesterday: string } {
  const today = istDateKey(now);
  return { today, yesterday: istDateKey(new Date(now.getTime() - 24 * 3_600_000)) };
}

export function canEditMarkDate(role: string, dateKey: string, now: Date): boolean {
  if (role === "ADMIN") return true;
  const { today, yesterday } = editableDateKeys(now);
  return dateKey === today || dateKey === yesterday;
}

export function summarize(marks: readonly (Mark | undefined)[]): { present: number; half: number; absent: number; unmarked: number } {
  const out = { present: 0, half: 0, absent: 0, unmarked: 0 };
  for (const m of marks) {
    if (m === "PRESENT") out.present++;
    else if (m === "HALF") out.half++;
    else if (m === "ABSENT") out.absent++;
    else out.unmarked++;
  }
  return out;
}
