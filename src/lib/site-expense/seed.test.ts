import { describe, expect, it } from "vitest";
import { buildCategorySeedRows } from "./seed";

describe("category seed", () => {
  const rows = buildCategorySeedRows();
  it("seeds 11 groups from categories.json plus one fallback in group 11", () => {
    expect(new Set(rows.map((r) => r.groupName)).size).toBe(11);
    expect(rows.filter((r) => r.isFallback)).toEqual([expect.objectContaining({ name: "Uncategorized", groupName: "11. Other / Uncategorized" })]);
  });
  it("names are unique", () => {
    expect(new Set(rows.map((r) => r.name)).size).toBe(rows.length);
  });
  it("Site form lists: 6 material, 14 mistri; Scaffolding and Hardware are NOT in the form", () => {
    expect(rows.filter((r) => r.formKind === "MATERIAL")).toHaveLength(6);
    expect(rows.filter((r) => r.formKind === "MISTRI")).toHaveLength(14);
    for (const n of ["Scaffolding", "Hardware"]) expect(rows.find((r) => r.name === n)).toMatchObject({ inSiteForm: false, formKind: "NONE" });
    expect(rows.find((r) => r.name === "Tiles")?.formKind).toBe("MATERIAL");
  });
});
