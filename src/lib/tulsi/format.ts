// Tulsi Earnings: money display. Integer maths only (no float rounding surprises).

const LAKH = 100_000;
const CRORE = 10_000_000;

/** n / d rounded half up, for non-negative integers. */
function divRoundHalfUp(n: number, d: number): number {
  return Math.floor((n * 2 + d) / (d * 2));
}

function twoDecimals(hundredths: number): string {
  const whole = Math.floor(hundredths / 100);
  const frac = String(hundredths % 100).padStart(2, "0");
  return `${whole}.${frac}`;
}

/** Cards and tables: `₹1.82 Cr`, `₹45.36 L`, `₹0`. Half up on integers. */
export function formatRupees(rupees: number): string {
  if (rupees === 0) return "₹0";
  if (rupees < 1000) return `₹${rupees}`;
  const lakhHundredths = divRoundHalfUp(rupees, 1000); // hundredths of a lakh
  if (lakhHundredths < 10_000) return `₹${twoDecimals(lakhHundredths)} L`;
  const croreHundredths = divRoundHalfUp(rupees, LAKH); // hundredths of a crore
  return `₹${twoDecimals(croreHundredths)} Cr`;
}

/** Chart bar labels: whole lakh, rounded half to even. */
export function wholeLakhHalfEven(rupees: number): number {
  const q = Math.floor(rupees / LAKH);
  const r = rupees % LAKH;
  if (r * 2 > LAKH) return q + 1;
  if (r * 2 === LAKH) return q % 2 === 0 ? q : q + 1;
  return q;
}

/** Full rupees with Indian grouping, e.g. `₹9,000`. */
export function formatRupeesFull(rupees: number): string {
  return `₹${rupees.toLocaleString("en-IN")}`;
}

export { LAKH, CRORE };

/** Lakh with two decimals and no unit or symbol (for tables headed "₹ lakh"), half up: 150000 -> "1.50". */
export function formatLakhPlain(rupees: number): string {
  return twoDecimals(divRoundHalfUp(rupees, 1000));
}
