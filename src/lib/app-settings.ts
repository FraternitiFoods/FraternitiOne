import { db } from "@/lib/db";

/**
 * Known app_settings keys (plan.md section 3). Stored as a generic key/value
 * table so new settings can be added without a migration — this module is
 * the single place that knows the key names, value shapes and defaults;
 * nothing else should read/write AppSetting rows directly.
 */
export const APP_SETTING_KEYS = [
  "mode",
  "companyName",
  "companyAddress",
  "companyGstin",
  "companyPhone",
  "companyEmail",
  "signatoryName",
  "defaultGstPercent",
  "defaultPaymentTerms",
  "defaultDeliveryDays",
  "poTerms",
  "urgentDays",
  "soonDays",
  "poNumberPrefix",
  // RM seed blueprint (2026-12-02)
  "siteBrands",
  "idCounters",
  "emailMode",
  "poSerialFloor",
  "trackDispatcherName",
  "trackDispatcherEmail",
  "trackFollowUpEmail",
  "trackCc",
  "trackSupervisors",
  "trackLinkDays",
] as const;

export type AppSettingKey = (typeof APP_SETTING_KEYS)[number];

export type ImportMode = "SHEET_LIVE" | "WEBSITE_LIVE";

/** LOG_ONLY (default): every outgoing PO/tracking email is only written to NotificationLog, never sent. An Admin switches to LIVE. */
export type EmailMode = "LOG_ONLY" | "LIVE";

/** Last PO serial already used in the sheet for a financial year ("26-27"): the website continues after it. */
export type PoSerialFloor = { fy: string; serial: number };

/** Monotonic counters so vendor / category-vendor codes are never reused, even if a row is deleted. */
export type IdCounters = { vendor: number; categoryVendor: Record<string, number> };

/** Site -> supervisor who gets the receiving-form link (sheet "PO Track Settings" rows 7+). Editable by Admin; never hard-coded. */
export type TrackSupervisor = { siteId: string; name: string; emails: string[] };

export type AppSettingsValues = {
  mode: ImportMode;
  companyName: string;
  companyAddress: string;
  companyGstin: string;
  companyPhone: string;
  companyEmail: string;
  signatoryName: string;
  defaultGstPercent: number;
  defaultPaymentTerms: string;
  defaultDeliveryDays: number;
  /** PO terms (plan.md section 6.6), shown as numbered lines on the PDF. */
  poTerms: string[];
  urgentDays: number;
  soonDays: number;
  /** PO numbering (plan.md section 4.5): "configurable prefix + running number," default format `<prefix>-<YYYY>-<NNNN>`. The real prefix/format still needs founder confirmation (section 9). */
  poNumberPrefix: string;
  /** Brands offered when creating a site (Outlet ID = BRAND-LOCATION). */
  siteBrands: string[];
  idCounters: IdCounters;
  emailMode: EmailMode;
  poSerialFloor: PoSerialFloor | null;
  trackDispatcherName: string;
  trackDispatcherEmail: string;
  trackFollowUpEmail: string;
  trackCc: string[];
  trackSupervisors: TrackSupervisor[];
  /** How many days a dispatch/receiving form link stays valid. */
  trackLinkDays: number;
};

/**
 * Defaults per plan.md section 3/6.6. Company/vendor identity fields (name,
 * address, GSTIN, signatory) are left blank on purpose — plan.md section 9
 * flags these as open questions for the founder, not something to guess.
 */
export const DEFAULT_APP_SETTINGS: AppSettingsValues = {
  mode: "SHEET_LIVE",
  companyName: "",
  companyAddress: "",
  companyGstin: "",
  companyPhone: "",
  companyEmail: "",
  signatoryName: "",
  defaultGstPercent: 18,
  defaultPaymentTerms: "50% advance, balance within 7 days after delivery",
  defaultDeliveryDays: 7,
  poTerms: [
    "Delivery within N days of the PO date.",
    "Goods must match the approved sample/photo; damaged or different goods are returned.",
    "Send goods with a GST invoice; the PO number must be written on the invoice.",
    "The company may cancel the PO if delivery is delayed.",
  ],
  urgentDays: 7,
  soonDays: 30,
  poNumberPrefix: "FF/PO",
  siteBrands: ["TULSI", "BLINKK", "BLINK", "PAVITRA", "MADURAI"],
  idCounters: { vendor: 0, categoryVendor: {} },
  emailMode: "LOG_ONLY",
  poSerialFloor: null,
  trackDispatcherName: "",
  trackDispatcherEmail: "",
  trackFollowUpEmail: "",
  trackCc: [],
  trackSupervisors: [],
  trackLinkDays: 30,
};

function isAppSettingKey(key: string): key is AppSettingKey {
  return (APP_SETTING_KEYS as readonly string[]).includes(key);
}

/** Reads all settings, falling back to defaults for any key not yet seeded. */
export async function getAppSettings(): Promise<AppSettingsValues> {
  const rows = await db.appSetting.findMany();
  const overrides = Object.fromEntries(
    rows.filter((row) => isAppSettingKey(row.key)).map((row) => [row.key, row.value])
  ) as Partial<AppSettingsValues>;
  return { ...DEFAULT_APP_SETTINGS, ...overrides };
}
