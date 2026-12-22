/**
 * Auto-fill of the KYC text fields from an uploaded PAN / Aadhaar file.
 * Pure parts only (prompt + validation) so they are unit-testable; the Gemini
 * call itself lives in src/lib/gemini.ts. The model's answer is never trusted:
 * every value is re-validated here, and the full Aadhaar number is never kept
 * (only the last 4 digits, same as the manual form).
 */

export type ExtractableKind = "PAN" | "AADHAAR";

export type ExtractedId = {
  panNumber?: string;
  panName?: string;
  aadhaarHolderName?: string;
  aadhaarLast4?: string;
};

export const ID_EXTRACT_PROMPTS: Record<ExtractableKind, string> = {
  PAN: 'This is an Indian PAN card. Return JSON {"panNumber": string, "name": string}. panNumber is the 10-character permanent account number. name is the cardholder name printed on the card. Use null for anything you cannot read clearly. Do not guess.',
  AADHAAR:
    'This is an Indian Aadhaar card. Return JSON {"name": string, "last4": string}. name is the cardholder name. last4 is ONLY the last 4 digits of the Aadhaar number; never output the other digits. Use null for anything you cannot read clearly. Do not guess.',
};

const PAN_PATTERN = /^[A-Z]{5}[0-9]{4}[A-Z]$/;

function cleanName(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const name = value.replace(/\s+/g, " ").trim();
  return name.length >= 2 && name.length <= 100 ? name : undefined;
}

/** Turns the model's raw text answer into the valid fields only (invalid or missing ones are dropped). */
export function parseIdExtraction(kind: ExtractableKind, rawText: string): ExtractedId {
  let json: unknown;
  try {
    json = JSON.parse(rawText);
  } catch {
    return {};
  }
  if (!json || typeof json !== "object") return {};
  const data = json as Record<string, unknown>;
  const name = cleanName(data.name);

  if (kind === "PAN") {
    const pan = typeof data.panNumber === "string" ? data.panNumber.replace(/\s+/g, "").toUpperCase() : "";
    return {
      ...(PAN_PATTERN.test(pan) ? { panNumber: pan } : {}),
      ...(name ? { panName: name } : {}),
    };
  }

  // Defensive: if the model returns more than 4 digits anyway, keep only the last 4.
  const digits = typeof data.last4 === "string" || typeof data.last4 === "number" ? String(data.last4).replace(/\D/g, "") : "";
  const last4 = digits.length >= 4 ? digits.slice(-4) : "";
  return {
    ...(name ? { aadhaarHolderName: name } : {}),
    ...(last4 ? { aadhaarLast4: last4 } : {}),
  };
}
