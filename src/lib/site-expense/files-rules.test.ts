import { describe, expect, it } from "vitest";
import { MAX_FILE_BYTES, buildFileKey, isOwnFileKey, validateFile } from "./files-rules";

describe("site expense file rules", () => {
  it("accepts images and PDF up to 10 MB", () => {
    expect(validateFile({ mimeType: "application/pdf", sizeBytes: MAX_FILE_BYTES })).toEqual({ ok: true, extension: "pdf" });
    expect(validateFile({ mimeType: "image/jpeg", sizeBytes: 1000 })).toEqual({ ok: true, extension: "jpg" });
  });
  it("rejects other types, empty and oversized files", () => {
    expect(validateFile({ mimeType: "video/mp4", sizeBytes: 10 }).ok).toBe(false);
    expect(validateFile({ mimeType: "image/png", sizeBytes: 0 }).ok).toBe(false);
    expect(validateFile({ mimeType: "image/png", sizeBytes: MAX_FILE_BYTES + 1 }).ok).toBe(false);
  });
  it("server-made keys pass; foreign / traversal keys do not", () => {
    const k = buildFileKey("entry-proof", "pdf");
    expect(isOwnFileKey(k, "entry-proof")).toBe(true);
    expect(isOwnFileKey(k, "token-proof")).toBe(false);
    expect(isOwnFileKey("site-expense/entry-proof/../../.env", "entry-proof")).toBe(false);
    expect(isOwnFileKey("site-tracker/a/b/c.jpg", "entry-proof")).toBe(false);
  });
});
