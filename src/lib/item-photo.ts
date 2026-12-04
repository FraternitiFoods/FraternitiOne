/**
 * Pure rules for Admin-uploaded Site BOQ item photos. No "server-only" and no
 * DOM: the browser shrink (image-resize.ts), the Server Action and vitest all
 * import it.
 *
 * Contract: the browser ALWAYS shrinks the picture to a JPEG before upload, and
 * the server accepts nothing but a JPEG of reasonable size. That keeps every
 * stored photo small, in a format PO PDFs can embed (pdf-lib reads PNG/JPG only),
 * and means a forged request can't store SVG/HTML/GIF under our Cloudinary account.
 */

/** Largest picture the browser will try to read (a 12 MP phone photo is ~5 MB, a RAW-ish export maybe 30). */
export const MAX_SOURCE_BYTES = 40 * 1024 * 1024;
/** Long edge of the stored photo; plenty for the 1200 px preview and the 40 px thumb. */
export const MAX_EDGE = 1600;
export const JPEG_QUALITY = 0.85;
/** If the first encode is still bigger than this, the browser retries smaller. */
export const SOFT_UPLOAD_BYTES = 3 * 1024 * 1024;
/** Hard server-side cap (Vercel rejects request bodies over 4.5 MB anyway). */
export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;

/** Scales (w, h) to fit inside max x max, keeping the ratio. Never upscales; never returns < 1 px. */
export function fitWithin(width: number, height: number, max: number): { width: number; height: number } {
  const w = Math.max(1, Math.round(width));
  const h = Math.max(1, Math.round(height));
  const longest = Math.max(w, h);
  if (longest <= max) return { width: w, height: h };
  const scale = max / longest;
  return { width: Math.max(1, Math.round(w * scale)), height: Math.max(1, Math.round(h * scale)) };
}

/** JPEG files start with FF D8 FF. */
export function isJpeg(bytes: Uint8Array): boolean {
  return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
}

/**
 * Cloudinary public id of one upload. Unique per upload on purpose: a replaced
 * or removed photo's old URL then keeps working, so a Purchase Order that
 * snapshotted it never loses its picture.
 */
export function newItemPhotoPublicId(itemId: string, now: number = Date.now()): string {
  return `item-photos/${itemId}-${now}`;
}
