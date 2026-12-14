import { fromPaise, toPaise } from "./money";
import {
  PAY_TYPES,
  TOKEN_SECTION_LABEL,
  type EntryLite,
  type PayType,
  type TokenSection,
} from "./types";

/**
 * Daily payment list ("token"), handoff 5.11. Rows are derived from entries:
 * nothing about a token is stored except per-entry pay type / date / section /
 * token-paid, so deleting an entry removes its line at once.
 */

export const TOKEN_NOTE = "PAYMENT PROCESSING IS SUBJECT TO APPROVAL & FUNDS AVAILABLE";

/** What is asked for on a token: amount paid, or for purchases only what is still payable (paid - received). */
export function tokenAmount(e: Pick<EntryLite, "amountPaid" | "amountReceived" | "purchaseRef">): number {
  const paid = toPaise(e.amountPaid);
  if (e.purchaseRef) return fromPaise(Math.max(paid - toPaise(e.amountReceived ?? 0), 0));
  return fromPaise(paid);
}

export type PayTypeChange =
  | { ok: true; payType: PayType | null; tokenDate: string | null; tokenSection: TokenSection | null }
  | { ok: false; error: string };

/**
 * Choosing a pay type: needs amount > 0; fills Token Date = today if empty and the
 * section defaults to Site. Clearing it clears date and section (the line leaves
 * that day) - but not while money has already been given, because Token Paid also
 * feeds contracts and advances.
 */
export function changePayType(
  entry: Pick<EntryLite, "amountPaid" | "tokenDate" | "tokenSection" | "tokenPaid" | "payType">,
  next: PayType | null,
  today: string
): PayTypeChange {
  if (next === null) {
    if (toPaise(entry.tokenPaid) > 0) {
      return { ok: false, error: "Is entry me Token Paid hai - pehle wo hatao, phir Pay Type hata sakte ho." };
    }
    return { ok: true, payType: null, tokenDate: null, tokenSection: null };
  }
  if (!(toPaise(entry.amountPaid) > 0)) {
    return { ok: false, error: "Amount 0 hai - Pay Type nahi lag sakta." };
  }
  return {
    ok: true,
    payType: next,
    tokenDate: entry.tokenDate ?? today,
    tokenSection: entry.tokenSection ?? "SITE",
  };
}

/** Changing the token date moves the line to that day. Only possible when a pay type is set. */
export function changeTokenDate(
  entry: Pick<EntryLite, "payType">,
  nextDate: string | null,
  today: string
): { ok: true; tokenDate: string } | { ok: false; error: string } {
  if (!entry.payType) return { ok: false, error: "Pehle A / B / P chuno, phir Token Date." };
  return { ok: true, tokenDate: nextDate ?? today };
}

/** Token Paid must be 0..amountPaid (handoff 5.11). */
export function validateTokenPaid(
  entry: Pick<EntryLite, "amountPaid" | "payType">,
  paid: number
): string | null {
  if (!entry.payType) return "Pehle A / B / P chuno, phir Token Paid.";
  if (!(paid >= 0)) return "Token Paid me sirf amount (number) likho.";
  if (toPaise(paid) > toPaise(entry.amountPaid)) return "Token Paid, Amount Paid se zyada nahi ho sakta.";
  return null;
}

/** Status of a token row: nothing given => Pending; balance left => Partial; else Paid. */
export type TokenStatus = "PENDING" | "PARTIAL" | "PAID";

export function tokenStatus(askedPaise: number, givenPaise: number): TokenStatus {
  if (givenPaise <= 0) return "PENDING";
  if (askedPaise - givenPaise > 0) return "PARTIAL"; // any paise left (handoff: balance > 0.005)
  return "PAID";
}

export type Abp = { A: number; B: number; P: number };
const zero = (): Abp => ({ A: 0, B: 0, P: 0 });
const addTo = (acc: Abp, t: PayType, v: number) => {
  acc[t] += v;
};
const total = (a: Abp) => a.A + a.B + a.P;

export type TokenLineRef = { entryId: string; label: string; amount: number; payType: PayType; given: number };

export type TokenRow = {
  /** "S:<siteId>" for a Site-section row, "E:<entryId>" otherwise (also the proof key). */
  key: string;
  section: TokenSection;
  siteId: string | null;
  siteName: string;
  /** Names of the people who filled the entries (Site rows) or the one filler (other rows). */
  fillers: string[];
  /** Site rows: one line per entry `category-amount (type)`. Other rows: the category / particulars. */
  lines: string[];
  lineRefs: TokenLineRef[];
  /** Asked / given per type, in rupees. */
  asked: Abp;
  given: Abp;
  askedTotal: number;
  givenTotal: number;
  balance: number;
  status: TokenStatus;
};

export type TokenSectionBlock = {
  section: TokenSection;
  label: string;
  rows: TokenRow[];
  asked: Abp;
  given: Abp;
  askedTotal: number;
  givenTotal: number;
  balance: number;
};

export type TokenDay = {
  day: string;
  sections: TokenSectionBlock[];
  asked: Abp;
  given: Abp;
  askedTotal: number;
  givenTotal: number;
  balance: number;
};

function paiseAbp(a: Abp): Abp {
  return { A: fromPaise(a.A), B: fromPaise(a.B), P: fromPaise(a.P) };
}

/**
 * Build the token of one day. `siteName(id)` and `categoryLabel(entry)` come from the caller.
 * Only live entries with pay type + token date = `day` + amount > 0 are on the token (approval
 * does NOT block a token).
 */
export function buildTokenDay(
  entries: readonly EntryLite[],
  day: string,
  siteName: (siteId: string | null, entry: EntryLite) => string
): TokenDay {
  const onDay = entries.filter(
    (e) => !e.deleted && e.payType !== null && e.tokenDate === day && tokenAmount(e) > 0
  );

  type Acc = { row: Omit<TokenRow, "asked" | "given" | "askedTotal" | "givenTotal" | "balance" | "status">; asked: Abp; given: Abp };
  const rows = new Map<string, Acc>();
  const order: string[] = [];

  for (const e of onDay) {
    const section: TokenSection = e.tokenSection ?? "SITE";
    const type = e.payType as PayType;
    const key = section === "SITE" && e.siteId ? `S:${e.siteId}` : `E:${e.id}`;
    const effectiveSection: TokenSection = section === "SITE" && !e.siteId ? "VENDOR_CONTRACTOR" : section;
    let acc = rows.get(key);
    if (!acc) {
      acc = {
        row: {
          key,
          section: effectiveSection,
          siteId: e.siteId,
          siteName: siteName(e.siteId, e),
          fillers: [],
          lines: [],
          lineRefs: [],
        },
        asked: zero(),
        given: zero(),
      };
      rows.set(key, acc);
      order.push(key);
    }
    const askedPaise = toPaise(tokenAmount(e));
    const givenPaise = Math.min(toPaise(e.tokenPaid), askedPaise);
    addTo(acc.asked, type, askedPaise);
    addTo(acc.given, type, givenPaise);
    const name = e.filledBy?.trim();
    if (name && !acc.row.fillers.includes(name)) acc.row.fillers.push(name);
    const label = (e.categoryText || e.particulars).trim();
    acc.row.lines.push(`${label}-${fromPaise(askedPaise)} (${type})`);
    acc.row.lineRefs.push({ entryId: e.id, label, amount: fromPaise(askedPaise), payType: type, given: fromPaise(givenPaise) });
  }

  const sections: TokenSectionBlock[] = (["SITE", "VENDOR_CONTRACTOR", "OTHER_MISC"] as TokenSection[]).map((section) => {
    const blockRows: TokenRow[] = order
      .map((k) => rows.get(k)!)
      .filter((a) => a.row.section === section)
      .map((a) => {
        const askedT = total(a.asked);
        const givenT = total(a.given);
        return {
          ...a.row,
          asked: paiseAbp(a.asked),
          given: paiseAbp(a.given),
          askedTotal: fromPaise(askedT),
          givenTotal: fromPaise(givenT),
          balance: fromPaise(askedT - givenT),
          status: tokenStatus(askedT, givenT),
        };
      })
      .sort((a, b) => a.siteName.localeCompare(b.siteName) || a.key.localeCompare(b.key));
    const asked = zero();
    const given = zero();
    for (const r of blockRows) {
      for (const t of PAY_TYPES) {
        asked[t] += toPaise(r.asked[t]);
        given[t] += toPaise(r.given[t]);
      }
    }
    return {
      section,
      label: TOKEN_SECTION_LABEL[section],
      rows: blockRows,
      asked: paiseAbp(asked),
      given: paiseAbp(given),
      askedTotal: fromPaise(total(asked)),
      givenTotal: fromPaise(total(given)),
      balance: fromPaise(total(asked) - total(given)),
    };
  });

  const asked = zero();
  const given = zero();
  for (const s of sections) {
    for (const t of PAY_TYPES) {
      asked[t] += toPaise(s.asked[t]);
      given[t] += toPaise(s.given[t]);
    }
  }
  return {
    day,
    sections,
    asked: paiseAbp(asked),
    given: paiseAbp(given),
    askedTotal: fromPaise(total(asked)),
    givenTotal: fromPaise(total(given)),
    balance: fromPaise(total(asked) - total(given)),
  };
}

/**
 * Accounts types a "Given" amount for one pay-type column of a row. The per-entry
 * Token Paid stays the single source of truth, so the typed total is spread over
 * the row's entries of that type (in order, each capped at what it asked).
 * Returns the new tokenPaid per entry id, or an error when the typed amount is more
 * than the row asked for in that column.
 */
export function allocateRowGiven(
  lineRefs: readonly TokenLineRef[],
  type: PayType,
  givenTotal: number
): { ok: true; paid: Record<string, number> } | { ok: false; error: string } {
  const lines = lineRefs.filter((l) => l.payType === type);
  const askedPaise = lines.reduce((s, l) => s + toPaise(l.amount), 0);
  const wantPaise = toPaise(givenTotal);
  if (wantPaise < 0) return { ok: false, error: "Given me sirf amount (number) likho." };
  if (wantPaise > askedPaise) return { ok: false, error: "Given, manga hua (Asked) amount se zyada nahi ho sakta." };
  let left = wantPaise;
  const paid: Record<string, number> = {};
  for (const l of lines) {
    const take = Math.min(left, toPaise(l.amount));
    paid[l.entryId] = fromPaise(take);
    left -= take;
  }
  return { ok: true, paid };
}

// ------------------------------------------------------------------ tracker

export type TrackerDay = {
  day: string;
  asked: number;
  given: number;
  balance: number;
  pending: number;
  partial: number;
  paid: number;
  proofMissing: number;
  /** Nothing pending, partial or proof baaki. */
  done: boolean;
};

/**
 * One tracker line per day. `hasProof(rowKey)` says whether a row has at least one live proof file.
 * "proof baaki" counts rows where something was given but no proof is attached.
 */
export function buildTrackerDay(day: TokenDay, hasProof: (rowKey: string) => boolean): TrackerDay {
  let pending = 0;
  let partial = 0;
  let paid = 0;
  let proofMissing = 0;
  for (const s of day.sections) {
    for (const r of s.rows) {
      if (r.status === "PENDING") pending += 1;
      else if (r.status === "PARTIAL") partial += 1;
      else paid += 1;
      if (r.status !== "PENDING" && !hasProof(r.key)) proofMissing += 1;
    }
  }
  const rowCount = pending + partial + paid;
  return {
    day: day.day,
    asked: day.askedTotal,
    given: day.givenTotal,
    balance: day.balance,
    pending,
    partial,
    paid,
    proofMissing,
    done: rowCount > 0 && pending === 0 && partial === 0 && proofMissing === 0,
  };
}

/** Days that have at least one tokenised entry, newest first. */
export function tokenDays(entries: readonly EntryLite[]): string[] {
  const days = new Set<string>();
  for (const e of entries) {
    if (!e.deleted && e.payType !== null && e.tokenDate && tokenAmount(e) > 0) days.add(e.tokenDate);
  }
  return [...days].sort().reverse();
}
