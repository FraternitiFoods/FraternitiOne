import type { ExpenseFormGroup, ExpenseOptionKind } from "@prisma/client";

/**
 * First-run data for Site Expense (docs/site-expense/site-expense-handoff.md
 * section 12 and decisions D7/D8). Admin can edit all of it in Settings; the
 * ensure function only ever ADDS rows that are missing, it never overwrites.
 */

export const OTHER_GROUP_NAME = "11. Other / Uncategorized";

/** Handoff section 12, in sheet order. Groups 10 and 11 have no sub-items, so each gets one selectable row. */
const GROUPS: { mainGroup: string; items: string[] }[] = [
  {
    mainGroup: "1. Construction Work & Labour",
    items: [
      "Plumbing Material",
      "Plumbing Labour",
      "Electrical Material",
      "Electrical Labour",
      "Paint Material",
      "Paint Labour",
      "Carpenter Material",
      "Carpenter Labour",
      "Civil Material",
      "Civil Labour",
      "Tiles",
      "Tiles Labour/Mason",
      "Waterproofing",
      "Waste Material / Dismantling",
      "Gypsum Work",
      "Toughened Glass & Mirror",
      "MS Work",
      "Fire Safety",
      "Core Cutting",
      "Contractor",
      "Scaffolding",
      "Hardware Material",
    ],
  },
  {
    mainGroup: "2. Interior Work",
    items: [
      "Wallpaper",
      "Neon and Grass",
      "Front Facade (Board/Signage/Sculpture)",
      "Lights",
      "Tree & Flowers",
      "Mist Fans",
      "Opening Expenses",
      "Projector",
    ],
  },
  {
    mainGroup: "3. Brand Essentials",
    items: ["Uniforms", "Packaging", "Glasswares", "Cutlery Holders", "Petpooja Software", "Bill Folders"],
  },
  {
    mainGroup: "4. Kitchen",
    items: [
      "Equipments",
      "Crockery",
      "RO",
      "Geyser",
      "Utensils & Cutlery",
      "Coffee Machine",
      "Gas Pipeline",
      "Kitchen Ducting",
    ],
  },
  { mainGroup: "5. Electronics", items: ["POS", "TV", "CCTV", "Music System", "Cash Drawer"] },
  { mainGroup: "6. Furnitures", items: ["Outdoor Furniture", "Indoor Furniture", "Tables", "Swings etc."] },
  {
    mainGroup: "7. Office & Other",
    items: [
      "NSO Team Charges (Food+Travel+Stay)",
      "Site Supervisor Charges (Travel+Food+Stay)",
      "Salary-Supervisor",
      "Salary-Office Staff",
    ],
  },
  { mainGroup: "8. Transport", items: ["Trucks", "Porter / Shifting", "Courier"] },
  { mainGroup: "9. AC", items: ["AC Labour", "AC Machines", "AC Ducting"] },
  { mainGroup: "10. Advances & Misc Payments", items: ["Advances & Misc Payments"] },
  { mainGroup: OTHER_GROUP_NAME, items: ["Other / Uncategorized"] },
];

const TRAVEL_ITEM = "Site Supervisor Charges (Travel+Food+Stay)";

/** Handoff section 12: the six "...Material" items of group 1 = MATERIAL, the rest of group 1 = MISTRI, the travel item = TRAVEL, everything else NONE. */
export function formGroupFor(mainGroup: string, name: string): ExpenseFormGroup {
  if (name === TRAVEL_ITEM) return "TRAVEL";
  if (mainGroup.startsWith("1. ")) return name.endsWith(" Material") ? "MATERIAL" : "MISTRI";
  return "NONE";
}

export type SeedCategory = {
  mainGroup: string;
  name: string;
  sortOrder: number;
  formGroup: ExpenseFormGroup;
};

/** sortOrder steps by 10 so an Admin-added item can slot in later without renumbering. */
export const SEED_CATEGORIES: SeedCategory[] = GROUPS.flatMap((g, gi) =>
  g.items.map((name, ii) => ({
    mainGroup: g.mainGroup,
    name,
    sortOrder: (gi * 100 + ii) * 10,
    formGroup: formGroupFor(g.mainGroup, name),
  }))
);

/** D7: three configurable slots. Default labels from the handoff; the linked user is set in Settings. */
export const SEED_APPROVER_SLOTS = [
  { key: "SLOT_1", label: "Yash", sortOrder: 1 },
  { key: "SLOT_2", label: "Karan Sir", sortOrder: 2 },
  { key: "SLOT_3", label: "Rohit Sir", sortOrder: 3 },
] as const;

/** Payer code whose Received is entered by Accounts; any other payer auto-sets Received = Paid. */
export const PAYER_SITE_SUPERVISOR = "SITE_SUPERVISOR";

type SeedOption = { kind: ExpenseOptionKind; value: string; label: string; sortOrder: number };

/** Handoff section 6 (payers, modes), D8 (pay types A/B/P, labels editable) and section 7/11 (token sections). */
export const SEED_OPTIONS: SeedOption[] = [
  { kind: "PAYER", value: PAYER_SITE_SUPERVISOR, label: "Site Supervisor", sortOrder: 1 },
  { kind: "PAYER", value: "OFFICE", label: "Office", sortOrder: 2 },
  { kind: "PAYER", value: "KM_SIR_PAYMENT", label: "KM Sir Payment", sortOrder: 3 },
  { kind: "PAYER", value: "LOCALLY_BY_FRANCHISE", label: "Locally by Franchise", sortOrder: 4 },
  { kind: "MODE", value: "UPI", label: "UPI", sortOrder: 1 },
  { kind: "MODE", value: "OTHER", label: "OTHER", sortOrder: 2 },
  { kind: "PAY_TYPE", value: "A", label: "A", sortOrder: 1 },
  { kind: "PAY_TYPE", value: "B", label: "B", sortOrder: 2 },
  { kind: "PAY_TYPE", value: "P", label: "P", sortOrder: 3 },
  { kind: "TOKEN_SECTION", value: "SITE", label: "Site", sortOrder: 1 },
  { kind: "TOKEN_SECTION", value: "VENDOR_CONTRACTORS", label: "Vendor / Contractors", sortOrder: 2 },
  { kind: "TOKEN_SECTION", value: "OTHER_MISC", label: "Other / Misc", sortOrder: 3 },
];

/** Lists whose set of values is fixed by the app logic: only labels / active flag can change. */
export const FIXED_VALUE_KINDS: readonly ExpenseOptionKind[] = ["PAY_TYPE", "TOKEN_SECTION"];

export const OPTION_KIND_LABELS: Record<ExpenseOptionKind, string> = {
  PAYER: "Who paid (payers)",
  MODE: "Mode of payment",
  PAY_TYPE: "Pay type",
  TOKEN_SECTION: "Token sections",
};
