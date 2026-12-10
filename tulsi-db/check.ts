// `pnpm tulsi:check` — asserts the plan's numbers against the seed JSON + calc module. No database.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  AS_OF_YEAR, cumulativeShare, openStores, renewalRows, storeShare, sum, yearlyTotals, yearShare, type StoreLike,
} from "../src/lib/tulsi/calc";
import { formatRupees, wholeLakhHalfEven } from "../src/lib/tulsi/format";

const stores: (StoreLike & { area: string; signupOrder?: number })[] = JSON.parse(
  readFileSync(join(__dirname, "seed", "tulsi-stores.json"), "utf8"),
);
const open = openStores(stores);
let n = 0;
const eq = (actual: unknown, expected: unknown, label: string) => {
  assert.deepEqual(actual, expected, label);
  n++;
};

eq(stores.length, 100, "100 stores");
eq([1, 2, 3, 4, 5, 6, 7, 8].map((y) => stores.filter((s) => s.openYear === y).length), [5, 8, 10, 12, 14, 15, 17, 19], "openings by year");
eq(stores.filter((s) => s.held).length, 23, "held");

const lakh = yearlyTotals(stores).map((t) => (t / 100000).toFixed(2));
eq(lakh, ["10.20", "21.72", "34.44", "49.32", "66.36", "83.52", "103.80", "126.24", "108.00", "120.50", "128.00", "133.00", "138.00", "143.00", "145.50", "150.50", "155.50", "108.00", "126.75", "138.00"], "year 1-20 lakh");
const totals = yearlyTotals(stores);
eq(sum(totals), 209_035_000, "20-year total");
eq(cumulativeShare(stores, 5).total, 18_204_000, "to date");
assert.ok(cumulativeShare(stores, 4).total > 10_000_000 && cumulativeShare(stores, 3).total <= 10_000_000, "1 Cr crossing"); n++;

const y5 = yearShare(open, AS_OF_YEAR);
eq(y5.royalty, 4_536_000, "royalty this year");
eq(yearShare(open, 4).royalty, 3_132_000, "royalty year 4");
eq(y5.fee, 2_100_000, "signups this year");
eq(open.filter((s) => s.openYear === AS_OF_YEAR).length, 14, "14 signups");
eq(y5.firstRenewal + y5.secondRenewal, 0, "renewals this year");

const byTier = (t: number) => open.filter((s) => s.tier === t);
eq([1, 2, 3].map((t) => yearShare(byTier(t), 5).total), [3_900_000, 2_628_000, 108_000], "this year by tier");
eq([1, 2, 3].map((t) => byTier(t).length), [29, 19, 1], "stores by tier");
const toDate = [1, 2, 3].map((t) => cumulativeShare(byTier(t), 5).total);
eq(toDate, [10_884_000, 7_008_000, 312_000], "to date by tier");
eq(toDate.map((v) => Math.round((v / 18_204_000) * 100)), [60, 38, 2], "tier shares %");
eq(open.length, 49, "49 open");
eq(new Set(open.map((s) => s.city)).size, 13, "13 cities");
eq(cumulativeShare(open, 5).fee, 7_350_000, "signup fees to date");

const cityExpected: Record<string, [number, number, number]> = {
  Pune: [11, 1026000, 4080000], Nagpur: [6, 540000, 2304000], "Navi Mumbai": [5, 486000, 1452000], Nashik: [5, 432000, 1776000],
  Thane: [4, 432000, 1680000], Sambhajinagar: [4, 378000, 1464000], Dombivli: [3, 324000, 1800000], Kolhapur: [3, 324000, 1260000],
  Kalyan: [2, 216000, 1056000], Panvel: [2, 108000, 408000], Mumbai: [2, 108000, 408000], Ratnagiri: [1, 108000, 312000], "Sangli-Miraj": [1, 54000, 204000],
};
for (const [city, exp] of Object.entries(cityExpected)) {
  const cs = open.filter((s) => s.city === city);
  eq([cs.length, yearShare(cs, 5).royalty, cumulativeShare(cs, 5).total], exp, `city ${city}`);
}

const dharam = open.find((s) => s.area === "Dharampeth");
assert.ok(dharam, "Dharampeth exists");
eq(dharam.openYear, 1, "Dharampeth year");
eq(cumulativeShare([dharam], 5).total, 636_000, "Dharampeth earned");
eq(cumulativeShare([dharam], 5).royalty, 486_000, "Dharampeth royalty");
eq(renewalRows([dharam])[0].firstYear, 10, "Dharampeth renewal");

const rr = renewalRows(open);
eq(sum(rr.map((r) => r.firstAmount)), 12_250_000, "first renewals");
eq(sum(rr.map((r) => r.secondAmount)), 4_875_000, "second renewals");
eq(rr.filter((r) => r.secondYear).length, 13, "13 second renewals");

const payouts = [1_500_000, 1_584_000, 1_716_000, 1_836_000];
eq(payouts[0] + payouts[1] + payouts[2], 4_800_000, "paid");
eq(payouts[3], 1_836_000, "due");
eq(sum(payouts), 6_636_000, "payout total");
eq(sum(payouts), y5.royalty + y5.fee, "payouts match year 5 earnings");

eq([formatRupees(12_250_000), formatRupees(4_536_000), formatRupees(0), formatRupees(18_204_000), formatRupees(182_000_000)], ["₹1.23 Cr", "₹45.36 L", "₹0", "₹1.82 Cr", "₹18.20 Cr"], "formatRupees");
eq([wholeLakhHalfEven(12_050_000), wholeLakhHalfEven(14_550_000), wholeLakhHalfEven(10_000_000)], [120, 146, 100], "half-even labels");
eq(storeShare(1, 10).total, 250_000 + 108_000, "renewal year share");
void totals;

console.log(`tulsi:check OK (${n} assertions)`);
