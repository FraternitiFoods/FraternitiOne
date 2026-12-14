import { fromPaise, toPaise } from "./money";
import { siteKey } from "./site-match";
import type { EntryLite } from "./types";

/**
 * Contracts, contractor advances and the contract figures (handoff 5.13, 5.14).
 * "Paid" counts an entry's amountPaid in full, EXCEPT entries in the Vendor /
 * Contractor token section, which count only what was actually given (Token Paid).
 */

export type ContractLite = {
  id: string;
  code: string;
  /** null = "Multiple" master contract of a multi-site contractor. */
  siteId: string | null;
  contractor: string;
  label: string;
  price: number;
  deleted: boolean;
};

export type AdvanceMoveLite = { masterContractId: string; entryId: string; amount: number };

const live = (e: EntryLite) => !e.deleted;

/** Same contractor twice on one site: "Name", then "Name (2)", "Name (3)" ... */
export function nextContractLabel(contractor: string, labelsOnSite: readonly string[]): string {
  const name = contractor.trim().replace(/\s+/g, " ");
  const used = new Set(labelsOnSite.map((l) => l.toLowerCase()));
  let label = name;
  let n = 2;
  while (used.has(label.toLowerCase())) {
    label = `${name} (${n})`;
    n += 1;
  }
  return label;
}

/** Next code after the highest existing C-nnn. */
export function formatContractCode(n: number): string {
  return `C-${String(n).padStart(3, "0")}`;
}

/**
 * Contractor name on a Vendor / Contractor form -> that site's contract (or the
 * master when the form said "Multiple"). Auto-links only when exactly ONE contract
 * of that site matches: same name ignoring case/punctuation, or a partial match
 * when both names are 4+ characters.
 */
export function autoLinkContract<T extends { contractor: string; siteId: string | null; deleted?: boolean }>(
  party: string,
  contracts: readonly T[],
  siteId: string | null
): T | null {
  const want = siteKey(party);
  if (!want) return null;
  const hits = contracts.filter((c) => {
    if (c.deleted || c.siteId !== siteId) return false;
    const k = siteKey(c.contractor);
    if (!k) return false;
    return k === want || (k.length >= 4 && want.length >= 4 && (k.includes(want) || want.includes(k)));
  });
  return hits.length === 1 ? hits[0] : null;
}

/** "Multiple", "All sites", "Sab site" ... on the Vendor / Contractor form. */
export function isMultipleSite(raw: unknown): boolean {
  const k = String(raw ?? "").trim().toUpperCase().replace(/\s+/g, " ");
  return !!k && (k === "ALL" || k === "MULTI" || /^MULTIPLE/.test(k) || /^ALL SITES?/.test(k) || /^(SAB|SABHI) SITE/.test(k));
}

/** What an entry adds to "paid on its contract". */
export function contractPaidOf(e: EntryLite): number {
  return e.tokenSection === "VENDOR_CONTRACTOR" ? toPaise(e.tokenPaid) : toPaise(e.amountPaid);
}

export type ContractStatus = "OVER_PAID" | "FULLY_PAID" | "NOT_STARTED" | "IN_PROGRESS";

export function contractStatus(price: number, paid: number): ContractStatus {
  const p = toPaise(price);
  const d = toPaise(paid);
  if (d > p + 50) return "OVER_PAID"; // > price + 0.5
  if (Math.abs(p - d) < 50) return "FULLY_PAID"; // within 0.5
  if (d === 0) return "NOT_STARTED";
  return "IN_PROGRESS";
}

export type ContractFigures = {
  paid: number;
  balance: number;
  percent: number | null;
  status: ContractStatus;
  /** Approved Vendor / Contractor-section amount minus what was given. */
  payable: number;
};

/** Figures of an ordinary (site) contract from the entries linked to it. */
export function siteContractFigures(contract: ContractLite, entries: readonly EntryLite[]): ContractFigures {
  const linked = entries.filter((e) => live(e) && e.contractId === contract.id && !e.isAdvance);
  const paid = linked.reduce((s, e) => s + contractPaidOf(e), 0);
  const payable = linked
    .filter((e) => e.tokenSection === "VENDOR_CONTRACTOR" && e.ticks.length > 0)
    .reduce((s, e) => s + (toPaise(e.amountPaid) - toPaise(e.tokenPaid)), 0);
  return finish(contract.price, paid, payable);
}

function finish(price: number, paidPaise: number, payablePaise: number): ContractFigures {
  const pricePaise = toPaise(price);
  return {
    paid: fromPaise(paidPaise),
    balance: fromPaise(pricePaise - paidPaise),
    percent: pricePaise > 0 ? paidPaise / pricePaise : null,
    status: contractStatus(price, fromPaise(paidPaise)),
    payable: fromPaise(Math.max(payablePaise, 0)),
  };
}

/** Advance still unspent of a master contract: advance entries' Token Paid minus adjustments. */
export function advanceBalance(
  master: ContractLite,
  entries: readonly EntryLite[],
  moves: readonly AdvanceMoveLite[]
): number {
  const given = entries
    .filter((e) => live(e) && e.isAdvance && e.contractId === master.id)
    .reduce((s, e) => s + toPaise(e.tokenPaid), 0);
  const liveEntryIds = new Set(entries.filter(live).map((e) => e.id));
  const moved = moves
    .filter((m) => m.masterContractId === master.id && liveEntryIds.has(m.entryId))
    .reduce((s, m) => s + toPaise(m.amount), 0);
  return fromPaise(given - moved);
}

/**
 * Master contract "Paid" = advance Token Paid + the contractor's site contracts' paid
 * - the adjusted amounts (adjustments are counted once, inside the site contract).
 */
export function masterContractFigures(
  master: ContractLite,
  contracts: readonly ContractLite[],
  entries: readonly EntryLite[],
  moves: readonly AdvanceMoveLite[]
): ContractFigures & { advanceBalance: number } {
  const advGiven = entries
    .filter((e) => live(e) && e.isAdvance && e.contractId === master.id)
    .reduce((s, e) => s + toPaise(e.tokenPaid), 0);
  const shares = contracts.filter(
    (c) => !c.deleted && c.siteId !== null && c.contractor.trim().toLowerCase() === master.contractor.trim().toLowerCase()
  );
  const sharesPaid = shares.reduce((s, c) => s + toPaise(siteContractFigures(c, entries).paid), 0);
  const liveEntryIds = new Set(entries.filter(live).map((e) => e.id));
  const moved = moves
    .filter((m) => m.masterContractId === master.id && liveEntryIds.has(m.entryId))
    .reduce((s, m) => s + toPaise(m.amount), 0);
  const payable = entries
    .filter((e) => live(e) && e.isAdvance && e.contractId === master.id && e.tokenSection === "VENDOR_CONTRACTOR" && e.ticks.length > 0)
    .reduce((s, e) => s + (toPaise(e.amountPaid) - toPaise(e.tokenPaid)), 0);
  return { ...finish(master.price, advGiven + sharesPaid - moved, payable), advanceBalance: fromPaise(advGiven - moved) };
}

/** Validate an advance adjustment (handoff 5.14). Returns an error message or null. */
export function validateAdvanceAdjust(input: {
  amount: number;
  balance: number;
  shareContractId: string | null;
  shareContracts: readonly Pick<ContractLite, "id" | "siteId" | "deleted">[];
}): string | null {
  if (!(toPaise(input.amount) > 0)) return "Amount 0 se zyada likho.";
  const share = input.shareContracts.find((c) => c.id === input.shareContractId && !c.deleted && c.siteId !== null);
  if (!share) return "Is site me is contractor ka hissa (contract) nahi hai - pehle wo contract jodo.";
  if (toPaise(input.amount) > toPaise(input.balance)) {
    return `Advance balance sirf ${input.balance} hai - usse zyada adjust nahi ho sakta.`;
  }
  return null;
}
