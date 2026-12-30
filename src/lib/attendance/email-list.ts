import { z } from "zod";

/** Address lists of the attendance mails: the one validity rule, used by the chips box and by the server. Client-safe. */
export const MAX_EMAILS = 10;
export const EMAIL_INVALID = "This email address is not valid.";
export const EMAIL_TOO_MANY = `At most ${MAX_EMAILS} email addresses.`;
export const emailAddress = z.string().trim().toLowerCase().pipe(z.email(EMAIL_INVALID));

/** Moves every valid address of the typed or pasted text into the list. What is not valid stays in `rest`, with an error. */
export function addEmails(list: readonly string[], text: string): { list: string[]; rest: string; error: string | null } {
  const out = [...list];
  const rest: string[] = [];
  let error: string | null = null;
  for (const part of text.split(/[\s,;]+/).filter(Boolean)) {
    const parsed = emailAddress.safeParse(part);
    if (!parsed.success) {
      rest.push(part);
      error = EMAIL_INVALID;
    } else if (!out.includes(parsed.data)) {
      if (out.length >= MAX_EMAILS) {
        rest.push(part);
        error ??= EMAIL_TOO_MANY;
      } else out.push(parsed.data);
    }
  }
  return { list: out, rest: rest.join(", "), error };
}
