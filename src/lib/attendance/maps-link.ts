/**
 * Admin can set a site's point from a pasted Google Maps link or "lat, lng" text (docs/attendance-plan.md section 10).
 * `parseMapsText` is pure. A short link (maps.app.goo.gl) is resolved by following its redirects, but only to Google hosts.
 */
export type MapsParse = { kind: "coords"; lat: number; lng: number } | { kind: "short"; url: string } | { kind: "invalid" };

const num = "-?\\d{1,3}(?:\\.\\d+)?";
const PAIR = new RegExp(`(${num})\\s*,\\s*\\+?(${num})`);
const PLAIN = new RegExp(`^\\s*(${num})\\s*[, ]\\s*(${num})\\s*$`);

const validPoint = (lat: number, lng: number) => Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && !(lat === 0 && lng === 0);
const coords = (a: string, b: string): MapsParse => (validPoint(Number(a), Number(b)) ? { kind: "coords", lat: Number(a), lng: Number(b) } : { kind: "invalid" });

const isGoogleMapsHost = (host: string) => /(^|\.)google\.[a-z.]+$/.test(host);
const isShortHost = (host: string) => host === "maps.app.goo.gl" || host === "goo.gl";

export function parseMapsText(input: string): MapsParse {
  const text = (input ?? "").trim();
  if (!text) return { kind: "invalid" };

  const plain = text.match(PLAIN);
  if (plain) return coords(plain[1], plain[2]);

  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return { kind: "invalid" };
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return { kind: "invalid" };
  const host = url.hostname.toLowerCase();
  if (isShortHost(host)) return { kind: "short", url: url.toString() };
  if (!isGoogleMapsHost(host)) return { kind: "invalid" };

  const full = decodeURIComponent(url.pathname + url.search + url.hash.replace(/^#/, ""));
  // 1) the pin itself: !3d<lat>!4d<lng>   2) the viewport centre: @<lat>,<lng>,<zoom>   3) ?q= / ?ll= / ?query= / ?destination=   4) /search/<lat>,<lng>
  const pin = full.match(new RegExp(`!3d(${num})!4d(${num})`));
  if (pin) return coords(pin[1], pin[2]);
  const at = full.match(new RegExp(`@(${num}),(${num})`));
  if (at) return coords(at[1], at[2]);
  for (const key of ["q", "ll", "query", "destination", "center"]) {
    const v = url.searchParams.get(key);
    const m = v?.match(PAIR);
    if (m) return coords(m[1], m[2]);
  }
  const inPath = url.pathname.match(new RegExp(`/(?:search|place|dir)/(${num}),\\+?(${num})`));
  if (inPath) return coords(inPath[1], inPath[2]);
  return { kind: "invalid" };
}

type FetchLike = (url: string, init: { redirect: "manual"; signal: AbortSignal }) => Promise<{ status: number; headers: { get(name: string): string | null } }>;

/** Follows a short link's redirects (max 5 hops, 5 s each) and only ever to Google hosts, then parses the final URL. */
export async function resolveMapsLink(input: string, fetchImpl: FetchLike = fetch as unknown as FetchLike): Promise<{ lat: number; lng: number } | null> {
  let parsed = parseMapsText(input);
  let hops = 0;
  while (parsed.kind === "short" && hops < 5) {
    hops++;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 5000);
    try {
      const res = await fetchImpl(parsed.url, { redirect: "manual", signal: ctrl.signal });
      const location = res.headers.get("location");
      if (res.status < 300 || res.status >= 400 || !location) return null;
      const next = new URL(location, parsed.url);
      const host = next.hostname.toLowerCase();
      if (!isShortHost(host) && !isGoogleMapsHost(host)) return null; // never follow an open redirect off Google
      parsed = parseMapsText(next.toString());
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }
  return parsed.kind === "coords" ? { lat: parsed.lat, lng: parsed.lng } : null;
}
