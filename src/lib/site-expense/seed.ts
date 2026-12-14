import { CATEGORY_GROUPS, FALLBACK_CATEGORY, FALLBACK_GROUP, SITE_FORM_MATERIAL, SITE_FORM_MISTRI } from "./categories-seed";

export type CategorySeedRow = {
  groupName: string;
  name: string;
  sortOrder: number;
  inSiteForm: boolean;
  formKind: "MISTRI" | "MATERIAL" | "NONE";
  isFallback: boolean;
};

/** The rows the categories table starts with (handoff 5.2). Pure, so it is testable without a database. */
export function buildCategorySeedRows(): CategorySeedRow[] {
  const rows: CategorySeedRow[] = [];
  for (const g of CATEGORY_GROUPS) {
    g.items.forEach((name, i) => {
      const material = SITE_FORM_MATERIAL.includes(name);
      const mistri = SITE_FORM_MISTRI.includes(name);
      rows.push({
        groupName: g.name,
        name,
        sortOrder: i + 1,
        inSiteForm: material || mistri,
        formKind: material ? "MATERIAL" : mistri ? "MISTRI" : "NONE",
        isFallback: false,
      });
    });
  }
  rows.push({ groupName: FALLBACK_GROUP, name: FALLBACK_CATEGORY, sortOrder: 1, inSiteForm: false, formKind: "NONE", isFallback: true });
  return rows;
}
