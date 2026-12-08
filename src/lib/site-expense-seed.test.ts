import { describe, expect, it } from "vitest";
import { SEED_APPROVER_SLOTS, SEED_CATEGORIES, SEED_OPTIONS, formGroupFor } from "./site-expense-seed";

describe("site-expense seed (handoff section 12)", () => {
  it("has 11 main groups and no duplicate (group, name)", () => {
    expect(new Set(SEED_CATEGORIES.map((c) => c.mainGroup)).size).toBe(11);
    const keys = SEED_CATEGORIES.map((c) => `${c.mainGroup}|${c.name}`);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("group 1 has 22 items: 6 MATERIAL (the ...Material ones) and 16 MISTRI", () => {
    const g1 = SEED_CATEGORIES.filter((c) => c.mainGroup.startsWith("1. "));
    expect(g1).toHaveLength(22);
    const material = g1.filter((c) => c.formGroup === "MATERIAL").map((c) => c.name);
    expect(material).toEqual([
      "Plumbing Material",
      "Electrical Material",
      "Paint Material",
      "Carpenter Material",
      "Civil Material",
      "Hardware Material",
    ]);
    expect(g1.filter((c) => c.formGroup === "MISTRI")).toHaveLength(16);
    // "Waste Material / Dismantling" does not END in Material, so it is Mistri.
    expect(formGroupFor("1. Construction Work & Labour", "Waste Material / Dismantling")).toBe("MISTRI");
  });

  it("only the supervisor travel item is TRAVEL; everything outside group 1 is NONE", () => {
    const travel = SEED_CATEGORIES.filter((c) => c.formGroup === "TRAVEL");
    expect(travel.map((c) => c.name)).toEqual(["Site Supervisor Charges (Travel+Food+Stay)"]);
    const rest = SEED_CATEGORIES.filter((c) => !c.mainGroup.startsWith("1. ") && c.formGroup !== "TRAVEL");
    expect(rest.every((c) => c.formGroup === "NONE")).toBe(true);
  });

  it("groups 10 and 11 each have one selectable row", () => {
    expect(SEED_CATEGORIES.filter((c) => c.mainGroup.startsWith("10. "))).toHaveLength(1);
    expect(SEED_CATEGORIES.filter((c) => c.mainGroup.startsWith("11. "))).toHaveLength(1);
  });

  it("sort orders strictly increase", () => {
    for (let i = 1; i < SEED_CATEGORIES.length; i++) {
      expect(SEED_CATEGORIES[i].sortOrder).toBeGreaterThan(SEED_CATEGORIES[i - 1].sortOrder);
    }
  });

  it("seeds 3 approver slots and unique option codes per list", () => {
    expect(SEED_APPROVER_SLOTS.map((s) => s.key)).toEqual(["SLOT_1", "SLOT_2", "SLOT_3"]);
    const keys = SEED_OPTIONS.map((o) => `${o.kind}|${o.value}`);
    expect(new Set(keys).size).toBe(keys.length);
    expect(SEED_OPTIONS.filter((o) => o.kind === "PAY_TYPE").map((o) => o.value)).toEqual(["A", "B", "P"]);
  });
});
