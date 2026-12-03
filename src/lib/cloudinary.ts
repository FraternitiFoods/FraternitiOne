import { signUploadParams } from "@/lib/cloudinary-url";

/**
 * No "server-only" import on purpose: scripts/import-rm-seed.ts uploads with
 * this too, and the file only reads server env vars (nothing here is ever
 * imported by a client component).
 *
 * Item photos live on Cloudinary (free tier). Settings come from env vars:
 * CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET (never
 * printed or logged).
 */
export function cloudinaryConfig() {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
  const apiKey = process.env.CLOUDINARY_API_KEY;
  const apiSecret = process.env.CLOUDINARY_API_SECRET;
  if (!cloudName || !apiKey || !apiSecret) return null;
  return { cloudName, apiKey, apiSecret };
}

export type CloudinaryUpload = { url: string; publicId: string; bytes: number };

/**
 * Uploads one image (idempotent: the same `publicId` overwrites the previous
 * upload, so re-running an import never duplicates a photo).
 */
export async function uploadItemPhoto(params: {
  bytes: Uint8Array;
  contentType: string;
  /** e.g. "rm-seed/uniforms/r12" — becomes the Cloudinary public id (folders allowed). */
  publicId: string;
}): Promise<CloudinaryUpload> {
  const cfg = cloudinaryConfig();
  if (!cfg) throw new Error("Cloudinary is not configured (CLOUDINARY_CLOUD_NAME / API_KEY / API_SECRET).");

  const timestamp = Math.floor(Date.now() / 1000);
  const signed = { overwrite: "true", public_id: params.publicId, timestamp };
  const form = new FormData();
  form.set("file", new Blob([params.bytes as BlobPart], { type: params.contentType }), "photo");
  form.set("api_key", cfg.apiKey);
  form.set("timestamp", String(timestamp));
  form.set("public_id", params.publicId);
  form.set("overwrite", "true");
  form.set("signature", signUploadParams(signed, cfg.apiSecret));

  const res = await fetch(`https://api.cloudinary.com/v1_1/${cfg.cloudName}/image/upload`, { method: "POST", body: form });
  const json = (await res.json().catch(() => null)) as { secure_url?: string; public_id?: string; bytes?: number; error?: { message?: string } } | null;
  if (!res.ok || !json?.secure_url || !json.public_id) {
    throw new Error(`Cloudinary upload failed (${res.status}): ${json?.error?.message ?? "no detail"}`);
  }
  return { url: json.secure_url, publicId: json.public_id, bytes: json.bytes ?? params.bytes.length };
}
