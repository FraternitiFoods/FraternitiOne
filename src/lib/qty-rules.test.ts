import { describe, expect, it } from "vitest";
import { applyExtraQty, extraQtyPercent, sizeToQty, usesSizeQty } from "./qty-rules";

describe("applyExtraQty (Tiles +10%)", () => {
  it("adds 10% to the typed qty and records the base in the remark", () => {
    expect(applyExtraQty("Tiles", 100, null)).toEqual({ qty: 110, remarkSize: "Base qty: 100 (+10% = 110)" });
    expect(applyExtraQty("Tiles", 33, "")).toEqual({ qty: 36.3, remarkSize: "Base qty: 33 (+10% = 36.3)" });
  });
  it("replaces an older Base qty remark but keeps a user-written remark", () => {
    expect(applyExtraQty("Tiles", 10, "Base qty: 5 (+10% = 5.5)").remarkSize).toBe("Base qty: 10 (+10% = 11)");
    expect(applyExtraQty("Tiles", 10, "Floor 2 only").remarkSize).toBe("Floor 2 only");
  });
  it("does nothing for other categories or zero qty", () => {
    expect(applyExtraQty("Glassware", 100, "x")).toEqual({ qty: 100, remarkSize: "x" });
    expect(applyExtraQty("Tiles", 0, null)).toEqual({ qty: 0, remarkSize: null });
    expect(extraQtyPercent("Tiles")).toBe(10);
    expect(extraQtyPercent("Furniture")).toBe(0);
  });
});

describe("sizeToQty (Wallpaper / Photo Frames)", () => {
  it("converts W*H inches to sq ft, rounded", () => {
    expect(sizeToQty("58*141")).toBe(57); // 8178 / 144 = 56.79
    expect(sizeToQty("58x141")).toBe(57);
    expect(sizeToQty("58 X 141")).toBe(57);
    expect(sizeToQty("58×141 arch")).toBe(57);
  });
  it("multiplies by a trailing *N", () => {
    expect(sizeToQty("58*141*2")).toBe(114); // 56.79 x 2 = 113.58
  });
  it("never goes below 1 for a real size", () => {
    expect(sizeToQty("6*6")).toBe(1);
  });
  it("returns null for a remark that isn't a size", () => {
    expect(sizeToQty("blue")).toBeNull();
    expect(sizeToQty(null)).toBeNull();
    expect(sizeToQty("58")).toBeNull();
  });
  it("knows which categories use it", () => {
    expect(usesSizeQty("Wallpaper & Decor")).toBe(true);
    expect(usesSizeQty("Photo Frames")).toBe(true);
    expect(usesSizeQty("Tiles")).toBe(false);
  });
});
