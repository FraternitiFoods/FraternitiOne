/**
 * Browser-only: turns whatever picture the Admin picked (any size, PNG/WebP/
 * JPEG, phone photo with EXIF rotation, transparent PNG) into a small JPEG
 * before it is uploaded. Geometry lives in item-photo.ts (unit-tested).
 * Never import this from a Server Component or a Server Action.
 */
import { fitWithin, JPEG_QUALITY, MAX_EDGE, MAX_SOURCE_BYTES, SOFT_UPLOAD_BYTES } from "@/lib/item-photo";

/** Messages are shown to the user as-is. */
export class ImagePrepareError extends Error {}

const UNSUPPORTED = "This image format can't be read by your browser. Please use a JPG, PNG or WebP photo.";

/** Decoded pixels beyond this (~100 MP) can crash a phone's tab. */
const MAX_PIXELS = 100_000_000;

async function decode(file: File): Promise<{ source: CanvasImageSource; width: number; height: number; close: () => void }> {
  if (typeof createImageBitmap === "function") {
    try {
      // "from-image" applies the EXIF orientation, so phone photos aren't saved sideways.
      const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
      return { source: bmp, width: bmp.width, height: bmp.height, close: () => bmp.close() };
    } catch {
      // fall through to the <img> decoder (older browsers)
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = "async";
    img.src = url;
    await img.decode();
    return { source: img, width: img.naturalWidth, height: img.naturalHeight, close: () => URL.revokeObjectURL(url) };
  } catch {
    URL.revokeObjectURL(url);
    throw new ImagePrepareError(UNSUPPORTED);
  }
}

function encode(source: CanvasImageSource, width: number, height: number, quality: number): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new ImagePrepareError("Your browser can't process images here. Please try another browser.");
  // JPEG has no transparency: paint white first so a transparent PNG doesn't turn black.
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(source, 0, 0, width, height);
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new ImagePrepareError("Couldn't process this image. Please try another one."))),
      "image/jpeg",
      quality
    );
  });
}

/** Returns a JPEG Blob, long edge <= MAX_EDGE (and normally a few hundred KB). Throws ImagePrepareError with a user-facing message. */
export async function prepareItemPhoto(file: File): Promise<Blob> {
  if (!file.type.startsWith("image/")) throw new ImagePrepareError("Please choose an image file (JPG, PNG or WebP).");
  if (file.size > MAX_SOURCE_BYTES) {
    throw new ImagePrepareError(`That picture is over ${Math.round(MAX_SOURCE_BYTES / 1024 / 1024)} MB. Please choose a smaller one.`);
  }

  const decoded = await decode(file);
  try {
    if (decoded.width * decoded.height > MAX_PIXELS) {
      throw new ImagePrepareError("That picture has too many pixels for the browser to handle. Please choose a smaller one.");
    }
    const first = fitWithin(decoded.width, decoded.height, MAX_EDGE);
    let blob = await encode(decoded.source, first.width, first.height, JPEG_QUALITY);
    if (blob.size > SOFT_UPLOAD_BYTES) {
      const smaller = fitWithin(decoded.width, decoded.height, 1200);
      blob = await encode(decoded.source, smaller.width, smaller.height, 0.75);
    }
    return blob;
  } finally {
    decoded.close();
  }
}
