import { describe, expect, it } from "vitest";
import { CATEGORY_GROUPS, FALLBACK_CATEGORY } from "./categories-seed";
import { guessCategory } from "./category-guess";

const names = [...CATEGORY_GROUPS.flatMap((g) => g.items), FALLBACK_CATEGORY];

describe("category keyword guess", () => {
  it("1) particulars that start with a multi-word category name win (longest first)", () => {
    expect(guessCategory("Carpenter Material - 5000", names)).toBe("Carpenter Material");
    expect(guessCategory("Plumbing Labour paid", names)).toBe("Plumbing Labour");
    expect(guessCategory("Tiles Labour/Mason - Raju", names)).toBe("Tiles Labour/Mason");
  });

  it("2) first keyword rule in file order wins", () => {
    expect(guessCategory("Uniform for staff", names)).toBe("Uniforms");
    expect(guessCategory("auto fare to site", names)).toBe("Site Supervisor Charges (Travel+Food+Stay)");
    expect(guessCategory("cement 20 bags", names)).toBe("Civil Material");
  });

  it("'=x' needs the whole text to equal x", () => {
    expect(guessCategory("TV", names)).toBe("TV");
    expect(guessCategory("tv stand", names)).not.toBe("TV");
    expect(guessCategory("ro", names)).toBe("RO, Geyser");
  });

  it("'!x' blocks a rule: carpenter is not a painter", () => {
    expect(guessCategory("carpenter work", names)).toBe("Carpenter Labour");
    expect(guessCategory("penter 2 days", names)).toBe("Paint Labour");
    // file order matters (same as the sheet): "paint" in "painter" hits Paint Material first
    expect(guessCategory("painter 2 days", names)).toBe("Paint Material");
    expect(guessCategory("deduct", names)).toBe(FALLBACK_CATEGORY); // 'duct' but !deduct
  });

  it("3) nothing matches or empty -> Uncategorized", () => {
    expect(guessCategory("misc xyz", names)).toBe(FALLBACK_CATEGORY);
    expect(guessCategory("   ", names)).toBe(FALLBACK_CATEGORY);
  });
});
