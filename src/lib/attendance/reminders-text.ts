import { escapeHtml } from "./format";

/** Friendly Hinglish reminder mails for supervisors. Pure. No link on purpose: Check In works in the Android app, not in a browser. */
export type ReminderKind = "CHECK_IN" | "CHECK_OUT";

export function buildReminder(kind: ReminderKind, params: { name: string; site: string }): { subject: string; text: string; html: string } {
  const who = `${params.name} ji`;
  const site = params.site ? [`Site: ${params.site}`] : [];
  const [subject, ...lines] =
    kind === "CHECK_IN"
      ? [`${who}, aaj ka Check In karna mat bhoolna`, `Good morning ${who},`, "Site par pahunchte hi Fraterniti app kholo aur Check In kar do.", ...site, "Aapka din achha rahe!"]
      : [`${who}, aaj ka Check Out baaki hai`, `${who}, aapka aaj ka Check Out abhi baaki hai.`, "Site se nikalne se pehle Fraterniti app kholo aur Check Out kar do, warna aaj ka din poora nahi gina jayega.", ...site, "Abhi bhi kaam chal raha hai? Koi baat nahi, nikalte waqt kar dena."];
  return { subject, text: lines.join("\n\n"), html: `<div style="font-size:16px;line-height:1.5;">${lines.map((l) => `<p>${escapeHtml(l)}</p>`).join("")}</div>` };
}
