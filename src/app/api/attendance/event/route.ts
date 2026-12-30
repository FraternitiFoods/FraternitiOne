import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { Buffer } from "node:buffer";
import { getCurrentUser } from "@/lib/session";
import { ensureDbAwake } from "@/lib/db";
import { canMarkAttendance } from "@/lib/attendance/access";
import { getAttendanceSettings } from "@/lib/attendance/settings";
import type { AttGroup } from "@/lib/attendance/groups";
import { recordAttendanceEvent } from "@/lib/attendance/record-event";
import { clearTrackingToken, issueTrackingToken } from "@/lib/attendance/tracking-store";
import { buildAttendancePhotoKey, deleteAttendancePhoto, putAttendancePhoto, thumbKeyOf } from "@/lib/attendance/photo-storage";
import { createRateLimiter } from "@/lib/onboarding/chat-rate-limit";
import { MAX_PHOTO_BYTES, MAX_THUMB_BYTES, isPhotoStale, istClock, looksLikeJpeg } from "@/lib/attendance/rules";

/**
 * One Check In / Check Out tap: multipart (already compressed selfie + GPS + ids). The browser's own clock is never used.
 * Replies with plain messages only (Hinglish for supervisors, English for company employees), never codes or stack traces.
 */
// Best effort per server instance (like the onboarding chat): stops a stuck client loop or a script, not a global cap.
const limiter = createRateLimiter(15, 60_000);
const MAX_BODY_BYTES = MAX_PHOTO_BYTES + 60 * 1024;
const KEY_RE = /^[0-9a-f-]{36}$/i;
const DEVICE_RE = /^[0-9a-zA-Z-]{16,64}$/;

const TEXT_SITE = {
  login: "Login khatam ho gaya. Dobara login karo.",
  forbidden: "Aapko ye karne ki permission nahi hai.",
  tooMany: "Bahut baar try kiya. Thodi der ruko, phir Retry dabao.",
  photoBig: "Photo bahut badi hai. Dobara khichkar try karo.",
  photoSend: "Photo bhejne mein dikkat aayi. Dobara try karo.",
  invalid: "Kuch gadbad hui. Page refresh karke dobara try karo.",
  useApp: "Check In ab sirf Fraterniti Tracker app se hoga. App kholkar Check In karo.",
  photoBad: "Photo sahi nahi hai. Dobara khichkar try karo.",
  photoSave: "Photo save nahi ho payi. Internet check karke Retry dabao.",
  selfie: "Selfie zaroori hai. Photo khicho.",
};
const TEXT_COMPANY: typeof TEXT_SITE = {
  login: "You have been logged out. Please log in again.",
  forbidden: "Company attendance is not switched on for your account. Please contact Admin.",
  tooMany: "Too many tries. Wait a moment, then press Retry.",
  photoBig: "The photo is too big. Take it again.",
  photoSend: "Could not send the photo. Please try again.",
  invalid: "Something went wrong. Refresh the page and try again.",
  useApp: "Check In works only in the Fraterniti Tracker app. Open the app to check in.",
  photoBad: "This photo cannot be used. Take it again.",
  photoSave: "Could not save the photo. Check your internet and press Retry.",
  selfie: "A selfie is required. Please take a photo.",
};

const reply = (status: number, message: string, extra: Record<string, unknown> = {}) => NextResponse.json({ ok: false, message, ...extra }, { status });
const num = (v: FormDataEntryValue | null): number | null => {
  if (typeof v !== "string" || v.trim() === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

export async function POST(request: NextRequest) {
  // The company screen says so in the address; everything else is the supervisor screen.
  const group: AttGroup = new URL(request.url).searchParams.get("group") === "COMPANY" ? "COMPANY" : "SITE";
  const TEXT = group === "COMPANY" ? TEXT_COMPANY : TEXT_SITE;
  const user = await getCurrentUser();
  if (!user) return reply(401, TEXT.login);
  if (!canMarkAttendance(user, group)) return reply(403, TEXT.forbidden);

  if (!limiter.check(user.id)) return reply(429, TEXT.tooMany);
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY_BYTES) return reply(413, TEXT.photoBig);

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return reply(400, TEXT.photoSend);
  }

  const type = form.get("type");
  const siteId = form.get("siteId");
  const idempotencyKey = form.get("idempotencyKey");
  const deviceRaw = form.get("deviceId");
  if ((type !== "CHECK_IN" && type !== "PRESENCE" && type !== "CHECK_OUT") || typeof siteId !== "string" || !siteId || typeof idempotencyKey !== "string" || !KEY_RE.test(idempotencyKey)) {
    return reply(400, TEXT.invalid);
  }
  const deviceId = typeof deviceRaw === "string" && DEVICE_RE.test(deviceRaw) ? deviceRaw : null;

  const lat = num(form.get("lat"));
  const lng = num(form.get("lng"));
  const accuracy = num(form.get("accuracy"));
  const point = lat !== null && lng !== null && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && !(lat === 0 && lng === 0) ? { lat, lng } : null;

  await ensureDbAwake();
  const settings = await getAttendanceSettings(group);

  // Live tracking only works from the Android app (the web page cannot track in the background), so a tracked person
  // must check in from the app. The marker is added to the app's User-Agent (capacitor.config.json); it is a convenience, not a secret.
  const tracked = settings.liveTrackingEnabled && (group === "COMPANY" || user.role === "SITE_SUPERVISOR");
  if (tracked && type === "CHECK_IN" && !(request.headers.get("user-agent") ?? "").includes("FraternitiTracker")) {
    return reply(409, TEXT.useApp, { code: "USE_APP" });
  }

  // Photo: validated here (size + real JPEG bytes), then stored privately. Only the key goes to the DB.
  let photoKey: string | null = null;
  let thumbKey: string | null = null;
  const file = form.get("photo");
  if (file instanceof File && file.size > 0) {
    if (file.size > MAX_PHOTO_BYTES) return reply(413, TEXT.photoBig);
    const bytes = Buffer.from(await file.arrayBuffer());
    if (!looksLikeJpeg(bytes)) return reply(400, TEXT.photoBad);
    photoKey = buildAttendancePhotoKey();
    const mainKey = photoKey;
    // Optional ~96 px thumbnail for Admin tables. A bad or missing one is simply skipped, never an error.
    // It uploads at the same time as the selfie (one storage round trip instead of two).
    const thumb = form.get("thumb");
    let thumbUpload: Promise<string | null> = Promise.resolve(null);
    if (thumb instanceof File && thumb.size > 0 && thumb.size <= MAX_THUMB_BYTES) {
      const tb = Buffer.from(await thumb.arrayBuffer());
      if (looksLikeJpeg(tb)) {
        const key = thumbKeyOf(mainKey);
        thumbUpload = putAttendancePhoto(key, tb).then(
          () => key,
          (e) => {
            console.error("[attendance] thumbnail upload failed", e);
            return null;
          },
        );
      }
    }
    try {
      await putAttendancePhoto(mainKey, bytes);
    } catch (e) {
      console.error("[attendance] photo upload failed", e);
      const t = await thumbUpload;
      if (t) await deleteAttendancePhoto(t).catch(() => undefined);
      return reply(502, TEXT.photoSave);
    }
    thumbKey = await thumbUpload;
  } else if (settings.selfieRequired) {
    return reply(400, TEXT.selfie);
  }

  const lastModified = num(form.get("photoLastModified")); // only sent for the file-input fallback
  const result = await recordAttendanceEvent({
    userId: user.id,
    group,
    siteId,
    type,
    idempotencyKey,
    point,
    accuracyM: accuracy,
    photoKey,
    thumbKey,
    settings,
    photoNotLive: isPhotoStale(lastModified, Date.now()),
    deviceId,
    userAgent: request.headers.get("user-agent"),
    ip: request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null,
  });

  // A photo that did not end up on a new event is an orphan: remove it.
  if (photoKey && (!result.ok || result.duplicate)) {
    await deleteAttendancePhoto(photoKey).catch(() => undefined);
    if (thumbKey) await deleteAttendancePhoto(thumbKey).catch(() => undefined);
  }

  if (!result.ok) {
    const status = result.code === "DIFFERENT_PHONE" || result.code === "NOT_ALLOWED" || result.code === "NOT_ASSIGNED" ? 403 : 409;
    return reply(status, result.message, { code: result.code });
  }
  // The tracking token goes to the phone once, here. A repeated Check In answer (retry) gets a fresh one; Check Out revokes it.
  let trackingToken: string | undefined;
  if (tracked && type === "CHECK_IN") trackingToken = await issueTrackingToken(result.dayId);
  if (tracked && type === "CHECK_OUT") await clearTrackingToken(result.dayId);
  return NextResponse.json({ ok: true, time: istClock(result.serverTime), type, duplicate: result.duplicate, ...(trackingToken ? { trackingToken } : {}) });
}
