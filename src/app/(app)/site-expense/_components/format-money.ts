import { formatCurrency } from "@/lib/format";

/** ₹7,55,66,242 for whole rupees, ₹1,250.50 when there are paise. */
export function money(value: number | null | undefined): string {
  if (value === null || value === undefined) return "—";
  return formatCurrency(value, Number.isInteger(value) ? 0 : 2);
}
