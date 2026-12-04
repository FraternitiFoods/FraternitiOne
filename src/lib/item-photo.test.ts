import { describe, expect, it } from "vitest";
import { fitWithin, isJpeg, newItemPhotoPublicId } from "./item-photo";

describe("fitWithin", () => {
  it("scales a landscape image down by its long edge, keeping the ratio", () => {
    expect(fitWithin(4000, 3000, 1600)).toEqual({ width: 1600, height: 1200 });
  });
  it("scales a portrait image down by its long edge", () => {
    expect(fitWithin(3000, 4000, 1600)).toEqual({ width: 1200, height: 1600 });
  });
  it("never upscales a small image", () => {
    expect(fitWithin(300, 200, 1600)).toEqual({ width: 300, height: 200 });
    expect(fitWithin(1600, 1600, 1600)).toEqual({ width: 1600, height: 1600 });
  });
  it("never returns a zero-pixel side, even for an extreme panorama", () => {
    const r = fitWithin(100000, 10, 1600);
    expect(r.width).toBe(1600);
    expect(r.height).toBeGreaterThanOrEqual(1);
    expect(fitWithin(0, 0, 1600)).toEqual({ width: 1, height: 1 });
  });
});

describe("isJpeg", () => {
  it("accepts the JPEG magic bytes", () => {
    expect(isJpeg(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00]))).toBe(true);
  });
  it("rejects PNG, HTML, SVG, GIF and empty / too-short input", () => {
    expect(isJpeg(new Uint8Array([0x89, 0x50, 0x4e, 0x47]))).toBe(false);
    expect(isJpeg(new TextEncoder().encode("<html><script>alert(1)</script>"))).toBe(false);
    expect(isJpeg(new TextEncoder().encode("<svg xmlns='http://www.w3.org/2000/svg'/>"))).toBe(false);
    expect(isJpeg(new TextEncoder().encode("GIF89a"))).toBe(false);
    expect(isJpeg(new Uint8Array([0xff, 0xd8]))).toBe(false);
    expect(isJpeg(new Uint8Array([]))).toBe(false);
  });
});

describe("newItemPhotoPublicId", () => {
  it("is item-scoped and different for every upload", () => {
    expect(newItemPhotoPublicId("abc123", 1000)).toBe("item-photos/abc123-1000");
    expect(newItemPhotoPublicId("abc123", 1000)).not.toBe(newItemPhotoPublicId("abc123", 1001));
  });
});
