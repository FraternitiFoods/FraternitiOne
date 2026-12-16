"use client";

/** Browser-only helpers for the supervisor capture flow: device id, image compression, one GPS reading. */

const DEVICE_KEY = "fo_att_device";

export function getDeviceId(): string {
  const fromCookie = document.cookie.split("; ").find((c) => c.startsWith(`${DEVICE_KEY}=`))?.split("=")[1];
  let id: string | null = null;
  try {
    id = localStorage.getItem(DEVICE_KEY);
  } catch {
    /* private mode: fall back to the cookie */
  }
  id = id || fromCookie || crypto.randomUUID();
  try {
    localStorage.setItem(DEVICE_KEY, id);
  } catch {
    /* ignore */
  }
  document.cookie = `${DEVICE_KEY}=${id}; path=/; max-age=${60 * 60 * 24 * 730}; samesite=lax; secure`;
  return id;
}

const MAX_SIDE = 800;
const TARGET_BYTES = 450 * 1024;

type Drawable = { width: number; height: number; source: CanvasImageSource };

export function drawableFromVideo(v: HTMLVideoElement): Drawable {
  return { width: v.videoWidth, height: v.videoHeight, source: v };
}

export async function drawableFromFile(file: File): Promise<Drawable> {
  const bmp = await createImageBitmap(file);
  return { width: bmp.width, height: bmp.height, source: bmp };
}

/** Tiny (~96 px, a few KB) preview for Admin tables, made from the same capture. */
export const THUMB_OPTS = { maxSide: 96, qualities: [0.5, 0.4], targetBytes: 8 * 1024 } as const;

/** Resize to <= 800 px on the long side and JPEG-encode at ~0.6 (60-100 KB typical); lowers quality if still too big. */
export async function compressToJpeg(d: Drawable, opts: { maxSide?: number; qualities?: readonly number[]; targetBytes?: number } = {}): Promise<Blob> {
  const maxSide = opts.maxSide ?? MAX_SIDE;
  const qualities = opts.qualities ?? [0.6, 0.5, 0.4, 0.3];
  const targetBytes = opts.targetBytes ?? TARGET_BYTES;
  const scale = Math.min(1, maxSide / Math.max(d.width, d.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(d.width * scale));
  canvas.height = Math.max(1, Math.round(d.height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas");
  ctx.drawImage(d.source, 0, 0, canvas.width, canvas.height);
  for (const q of qualities) {
    const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/jpeg", q));
    if (!blob) throw new Error("encode");
    if (blob.size <= targetBytes || q === qualities[qualities.length - 1]) return blob;
  }
  throw new Error("encode");
}

export type GpsFix = { lat: number; lng: number; accuracyM: number };
export type GpsFailure = "DENIED" | "UNAVAILABLE";

/** One explicit reading (no watching, nothing in the background). */
export function readGps(): Promise<GpsFix> {
  return new Promise((resolve, reject) => {
    if (!("geolocation" in navigator)) return reject("UNAVAILABLE" satisfies GpsFailure);
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude, accuracyM: p.coords.accuracy }),
      (e) => reject((e.code === e.PERMISSION_DENIED ? "DENIED" : "UNAVAILABLE") satisfies GpsFailure),
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 },
    );
  });
}
