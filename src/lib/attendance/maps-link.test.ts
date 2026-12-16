import { describe, expect, it } from "vitest";
import { parseMapsText, resolveMapsLink } from "./maps-link";

describe("parseMapsText", () => {
  it("plain coordinates, with comma or space", () => {
    expect(parseMapsText("22.7196, 75.8577")).toEqual({ kind: "coords", lat: 22.7196, lng: 75.8577 });
    expect(parseMapsText(" 22.7196 75.8577 ")).toEqual({ kind: "coords", lat: 22.7196, lng: 75.8577 });
  });
  it("prefers the pin (!3d!4d) over the viewport centre (@)", () => {
    const u = "https://www.google.com/maps/place/TULSI+Indore/@22.7300,75.8500,17z/data=!3m1!4b1!4m6!3m5!1s0x0:0x0!8m2!3d22.7196!4d75.8577!16s";
    expect(parseMapsText(u)).toEqual({ kind: "coords", lat: 22.7196, lng: 75.8577 });
  });
  it("@lat,lng, ?q=, ?ll= and /search/ forms", () => {
    expect(parseMapsText("https://www.google.com/maps/@22.7196,75.8577,15z")).toMatchObject({ lat: 22.7196, lng: 75.8577 });
    expect(parseMapsText("https://maps.google.com/?q=22.7196,75.8577")).toMatchObject({ lat: 22.7196, lng: 75.8577 });
    expect(parseMapsText("https://www.google.com/maps?ll=22.7196%2C75.8577&z=16")).toMatchObject({ lat: 22.7196, lng: 75.8577 });
    expect(parseMapsText("https://www.google.com/maps/search/22.7196,+75.8577")).toMatchObject({ lat: 22.7196, lng: 75.8577 });
    expect(parseMapsText("https://www.google.co.in/maps/place/22.7196,75.8577")).toMatchObject({ lat: 22.7196, lng: 75.8577 });
  });
  it("short links are flagged for resolving", () => {
    expect(parseMapsText("https://maps.app.goo.gl/AbCd123")).toEqual({ kind: "short", url: "https://maps.app.goo.gl/AbCd123" });
  });
  it("rejects other sites, text without a point, out-of-range and (0,0)", () => {
    for (const bad of ["", "hello", "https://evil.com/maps/@22.7,75.8,15z", "https://www.google.com/maps/place/Indore", "91.5, 75.8", "22.7, 181", "0,0", "javascript:alert(1)", "https://notgoogle.com.evil.io/@22.7,75.8,1z"]) {
      expect(parseMapsText(bad).kind, bad).toBe("invalid");
    }
  });
});

describe("resolveMapsLink", () => {
  const redirect = (to: string) => async () => ({ status: 302, headers: { get: () => to } });
  it("follows a short link to the full Google Maps URL", async () => {
    const r = await resolveMapsLink("https://maps.app.goo.gl/x", redirect("https://www.google.com/maps/place/A/@22.7,75.8,17z/data=!3d22.7196!4d75.8577"));
    expect(r).toEqual({ lat: 22.7196, lng: 75.8577 });
  });
  it("refuses to follow a redirect to another site", async () => {
    expect(await resolveMapsLink("https://maps.app.goo.gl/x", redirect("https://evil.com/@22.7,75.8,1z"))).toBeNull();
  });
  it("gives up on a non-redirect answer, a loop, or a network error", async () => {
    expect(await resolveMapsLink("https://maps.app.goo.gl/x", async () => ({ status: 200, headers: { get: () => null } }))).toBeNull();
    expect(await resolveMapsLink("https://maps.app.goo.gl/x", redirect("https://maps.app.goo.gl/y"))).toBeNull();
    expect(await resolveMapsLink("https://maps.app.goo.gl/x", async () => { throw new Error("net"); })).toBeNull();
  });
  it("works without a network for coordinates and links that already have them", async () => {
    expect(await resolveMapsLink("22.7196, 75.8577")).toEqual({ lat: 22.7196, lng: 75.8577 });
  });
});
