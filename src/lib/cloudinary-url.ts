import { createHash } from "node:crypto";

/**
 * Pure Cloudinary helpers (no network, no env) so they can be unit-tested.
 * Upload itself is in cloudinary.ts. No Cloudinary SDK: a signed upload is
 * one multipart POST, so a dependency isn't worth it.
 */

/**
 * Cloudinary's upload signature: SHA-1 over the sorted `key=value` pairs
 * (joined by "&", excluding file / cloud_name / resource_type / api_key)
 * with the API secret appended.
 */
export function signUploadParams(params: Record<string, string | number | boolean>, apiSecret: string): string {
  const toSign = Object.keys(params)
    .filter((k) => !["file", "cloud_name", "resource_type", "api_key"].includes(k))
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join("&");
  return createHash("sha1").update(toSign + apiSecret).digest("hex");
}

/**
 * A resized/optimised delivery URL for a Cloudinary image URL
 * (`.../upload/v123/abc.jpg` -> `.../upload/c_fill,w_96,h_96,q_auto,f_auto/v123/abc.jpg`).
 * Anything that isn't a Cloudinary upload URL is returned unchanged, so legacy
 * non-Cloudinary photos still render.
 */
export function cloudinaryThumb(url: string, size: number): string {
  const marker = "/image/upload/";
  const i = url.indexOf(marker);
  if (!url.startsWith("https://res.cloudinary.com/") || i === -1) return url;
  const head = url.slice(0, i + marker.length);
  const tail = url.slice(i + marker.length);
  return `${head}c_fill,w_${size},h_${size},q_auto,f_auto/${tail}`;
}

/**
 * The WHOLE image, scaled down to fit inside maxEdge x maxEdge (never cropped,
 * never upscaled) — for the click-to-enlarge preview, where cloudinaryThumb's
 * square crop would cut the picture. Non-Cloudinary URLs are returned unchanged.
 */
export function cloudinaryFit(url: string, maxEdge: number): string {
  const marker = "/image/upload/";
  const i = url.indexOf(marker);
  if (!url.startsWith("https://res.cloudinary.com/") || i === -1) return url;
  const head = url.slice(0, i + marker.length);
  const tail = url.slice(i + marker.length);
  return `${head}c_limit,w_${maxEdge},h_${maxEdge},q_auto,f_auto/${tail}`;
}
