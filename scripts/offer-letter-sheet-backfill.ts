/**
 * Sends every saved offer letter to the Google Sheet. Safe to run again (rows are matched by letter id).
 * Needs OFFER_SHEET_WEBHOOK_URL / OFFER_SHEET_WEBHOOK_SECRET in the environment. Reads the DB only.
 * Prod: npx tsx scripts/prod-db.ts run --owner-ok -- npx tsx scripts/offer-letter-sheet-backfill.ts
 */
import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { dateToIso } from "../src/lib/offer-letter/dates";
import { offerSheetRow, pushOfferLettersToSheet } from "../src/lib/offer-letter/sheet-sync";

async function main() {
  const db = new PrismaClient();
  try {
    const letters = await db.offerLetter.findMany({ orderBy: { createdAt: "asc" } });
    const rows = letters.map((r) =>
      offerSheetRow({
        ...r,
        data: { ...r, letterDate: dateToIso(r.letterDate), reportingDate: dateToIso(r.reportingDate), acceptBy: dateToIso(r.acceptBy) },
      }),
    );
    for (let i = 0; i < rows.length; i += 50) await pushOfferLettersToSheet(rows.slice(i, i + 50));
    console.log(`Sent ${rows.length} offer letters to the sheet.`);
  } finally {
    await db.$disconnect();
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
