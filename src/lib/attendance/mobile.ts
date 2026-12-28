/**
 * Site Supervisors log in with their mobile number, stored as `User.username` (docs/attendance-plan.md section 19).
 * Pure + client-safe. Accepts "98765 43210", "+91 98765-43210", "09876543210", "919876543210" and returns the
 * 10-digit Indian mobile ("9876543210"), or null when the input is not one (Indian mobiles start with 6-9).
 */
export function normalizeMobile(input: string): string | null {
  let digits = input.replace(/[\s\-().]/g, "");
  if (digits.startsWith("+")) digits = digits.slice(1);
  if (!/^\d+$/.test(digits)) return null;
  if (digits.length === 12 && digits.startsWith("91")) digits = digits.slice(2);
  else if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
  return /^[6-9]\d{9}$/.test(digits) ? digits : null;
}

/** Placeholder login email for a supervisor with no email (User.email is required + unique; `.invalid` can never receive mail). */
export function supervisorPlaceholderEmail(mobile: string): string {
  return `${mobile}@supervisor.invalid`;
}

/** False for the placeholder above: mailing it would only bounce. */
export function hasRealEmail(email: string): boolean {
  return !email.toLowerCase().endsWith(".invalid");
}
