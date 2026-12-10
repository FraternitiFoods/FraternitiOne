// `pnpm tulsi:seed` — sample data for the Tulsi investor demo. Safe to run twice (upserts by natural key).
import bcrypt from "bcryptjs";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { loadTulsiEnv } from "./env";

type SeedStore = { city: string; area: string; tier: number; openYear: number; held: boolean; signupOrder?: number };

const PAYOUTS_YEAR_5 = [
  { quarter: 1, amountRupees: 1_500_000, status: "PAID" },
  { quarter: 2, amountRupees: 1_584_000, status: "PAID" },
  { quarter: 3, amountRupees: 1_716_000, status: "PAID" },
  { quarter: 4, amountRupees: 1_836_000, status: "DUE" },
] as const;

const SCENARIOS = [
  { label: "Base case", totalRupees: 209_000_000, sortOrder: 1, isStress: false },
  { label: "Sales ₹20 L a month", totalRupees: 154_300_000, sortOrder: 2, isStress: false },
  { label: "80% collection", totalRupees: 167_200_000, sortOrder: 3, isStress: false },
  { label: "Held sites removed", totalRupees: 161_200_000, sortOrder: 4, isStress: false },
  { label: "Combined stress case", totalRupees: 66_200_000, sortOrder: 5, isStress: true },
];

async function main() {
  loadTulsiEnv();
  const password = process.env.TULSI_DEMO_PASSWORD;
  if (!password || password.length < 10) throw new Error("TULSI_DEMO_PASSWORD must be set (at least 10 characters). Aborting.");

  const { PrismaClient } = await import("@tulsi-db/client");
  const db = new PrismaClient();
  try {
    const stores: SeedStore[] = JSON.parse(readFileSync(join(__dirname, "seed", "tulsi-stores.json"), "utf8"));
    for (const s of stores) {
      const data = { tier: s.tier, openYear: s.openYear, held: s.held, signupOrder: s.signupOrder ?? null };
      await db.tulsiStore.upsert({ where: { city_area: { city: s.city, area: s.area } }, create: { city: s.city, area: s.area, ...data }, update: data });
    }
    for (const p of PAYOUTS_YEAR_5) {
      await db.tulsiPayout.upsert({
        where: { licenceYear_quarter: { licenceYear: 5, quarter: p.quarter } },
        create: { licenceYear: 5, ...p },
        update: { amountRupees: p.amountRupees, status: p.status },
      });
    }
    for (const sc of SCENARIOS) {
      await db.tulsiScenario.upsert({ where: { label: sc.label }, create: sc, update: sc });
    }
    const passwordHash = await bcrypt.hash(password, 12);
    await db.tulsiUser.upsert({
      where: { email: "demo@tulsi.demo" },
      create: { email: "demo@tulsi.demo", passwordHash, name: "Demo Participant", alertPayout: true, alertSignup: true, alertRenewal: true, alertRoyaltySummary: true, alertStoreClosed: false },
      update: { passwordHash },
    });
    const [st, po, sc, us] = await Promise.all([db.tulsiStore.count(), db.tulsiPayout.count(), db.tulsiScenario.count(), db.tulsiUser.count()]);
    console.log(`Seeded: stores=${st} payouts=${po} scenarios=${sc} users=${us}`);
  } finally {
    await db.$disconnect();
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
