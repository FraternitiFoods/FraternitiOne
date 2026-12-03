import { describe, expect, it } from "vitest";
import { hashToken, isTokenUsable, looksLikeToken, newRawToken } from "./track-token-core";

describe("track tokens", () => {
  it("generates a long random url-safe token that passes the shape check", () => {
    const a = newRawToken();
    const b = newRawToken();
    expect(a).not.toBe(b);
    expect(looksLikeToken(a)).toBe(true);
    expect(looksLikeToken("short")).toBe(false);
    expect(looksLikeToken(`${a}x`)).toBe(false);
    expect(looksLikeToken("../../etc/passwd".padEnd(43, "a"))).toBe(false);
  });
  it("stores only a one-way hash, stable for the same token", () => {
    const t = newRawToken();
    expect(hashToken(t)).toBe(hashToken(t));
    expect(hashToken(t)).not.toContain(t);
    expect(hashToken(t)).toMatch(/^[0-9a-f]{64}$/);
  });
  it("is usable only before expiry and before revocation", () => {
    const now = new Date("2026-12-10T00:00:00Z");
    expect(isTokenUsable({ expiresAt: new Date("2026-12-11T00:00:00Z"), revokedAt: null }, now)).toBe(true);
    expect(isTokenUsable({ expiresAt: new Date("2026-12-09T00:00:00Z"), revokedAt: null }, now)).toBe(false);
    expect(isTokenUsable({ expiresAt: new Date("2026-12-11T00:00:00Z"), revokedAt: now }, now)).toBe(false);
  });
});
