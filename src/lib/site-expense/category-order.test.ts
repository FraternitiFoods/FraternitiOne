import { describe, expect, it } from "vitest";
import { compareCategories } from "./category-order";

describe("compareCategories", () => {
  it("orders groups by their number, not as text", () => {
    const groups = ["1. A", "10. J", "11. K", "2. B", "9. I"].map((groupName) => ({ groupName }));
    expect(groups.sort(compareCategories).map((g) => g.groupName)).toEqual(["1. A", "2. B", "9. I", "10. J", "11. K"]);
  });
  it("keeps sortOrder inside a group", () => {
    const rows = [{ groupName: "2. B", sortOrder: 2 }, { groupName: "2. B", sortOrder: 1 }];
    expect(rows.sort(compareCategories).map((r) => r.sortOrder)).toEqual([1, 2]);
  });
});
