import { describe, expect, it } from "vitest";
import { cloudinaryThumb, signUploadParams } from "./cloudinary-url";

describe("signUploadParams", () => {
  it("matches Cloudinary's documented example (sorted params + secret, SHA-1)", () => {
    // Cloudinary docs: eager=w_400,h_300,c_pad|w_260,h_200,c_crop&public_id=sample_image&timestamp=1315060510 + secret
    const sig = signUploadParams(
      { timestamp: 1315060510, public_id: "sample_image", eager: "w_400,h_300,c_pad|w_260,h_200,c_crop", file: "ignored", api_key: "ignored" },
      "abcd"
    );
    expect(sig).toBe("bfd09f95f331f558cbd1320e67aa8d488770583e");
  });
  it("does not depend on key order", () => {
    expect(signUploadParams({ b: 2, a: 1 }, "s")).toBe(signUploadParams({ a: 1, b: 2 }, "s"));
  });
});

describe("cloudinaryThumb", () => {
  it("inserts a resize transformation into a Cloudinary upload URL", () => {
    expect(cloudinaryThumb("https://res.cloudinary.com/demo/image/upload/v1/rm/a.jpg", 96)).toBe(
      "https://res.cloudinary.com/demo/image/upload/c_fill,w_96,h_96,q_auto,f_auto/v1/rm/a.jpg"
    );
  });
  it("returns any other URL unchanged", () => {
    expect(cloudinaryThumb("https://example.com/x.jpg", 96)).toBe("https://example.com/x.jpg");
  });
});
