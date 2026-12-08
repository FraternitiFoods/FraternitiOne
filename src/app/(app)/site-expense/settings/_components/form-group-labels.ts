// Not a "use client" file on purpose: the Settings server page reads this value.
// A constant exported from a client module reaches a Server Component as an
// empty client reference, which breaks the page in production builds.
export const FORM_GROUP_LABELS = {
  MISTRI: "Mistri list",
  MATERIAL: "Material list",
  TRAVEL: "Travel list",
  NONE: "Entry Desk only",
} as const;
