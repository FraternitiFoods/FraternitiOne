import "dotenv/config";
import { chromium } from "@playwright/test";

/**
 * Verifies the DB cold-start guard (src/components/db-warmer.tsx + ensureDbAwake in src/lib/db.ts):
 *  - opening /login pings /api/health once (wakes a sleeping Neon compute while the user types);
 *  - refocusing the tab within 4 min does NOT ping again, after > 4 min it does;
 *  - submitting a login for a non-existent account goes through the guarded login action and shows the normal
 *    error message (no crash screen).
 * Needs `pnpm dev` running. Creates no data (the identifier used does not exist).
 */
const BASE = "http://localhost:3000";
let failures = 0;
function check(label: string, cond: boolean) {
  console.log(cond ? "OK  " : "FAIL", "-", label);
  if (!cond) failures++;
}

async function main() {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  let pings = 0;
  page.on("request", (r) => {
    if (new URL(r.url()).pathname === "/api/health") pings++;
  });
  await page.goto(`${BASE}/login`, { waitUntil: "networkidle" });
  await page.waitForTimeout(500);
  check("opening /login pings /api/health once", pings === 1);
  // Fake clock only AFTER hydration (a clock installed earlier stalls React's scheduler timers).
  await page.clock.install({ time: Date.now() });

  const refocus = () => page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await page.clock.fastForward(60_000);
  await refocus();
  await page.waitForTimeout(300);
  check("refocus after 1 min does not ping again", pings === 1);

  await page.clock.fastForward(5 * 60_000);
  await refocus();
  await page.waitForTimeout(500);
  check("refocus after > 4 min pings again", pings === 2);

  await page.clock.resume();
  await page.fill('input[name="identifier"]', "tmp-e2e-db-warm-nobody@example.com");
  await page.fill('input[name="password"]', "not-a-real-password");
  await page.click('button[type="submit"]');
  await page.waitForTimeout(3000);
  const text = await page.locator("body").innerText();
  check("login for an unknown account shows the normal error (guarded action, no crash screen)", !/Something went wrong/i.test(text) && /invalid|incorrect|wrong/i.test(text));

  await browser.close();
  console.log(failures === 0 ? "ALL PASSED" : `${failures} FAILED`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
