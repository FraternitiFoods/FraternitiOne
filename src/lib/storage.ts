import "server-only";

import { randomUUID } from "node:crypto";
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  DeleteObjectCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { Buffer } from "node:buffer";

// Backblaze B2 (S3-compatible API) — switched from the originally planned
// Cloudflare R2 (plan.md section 5) because R2 requires a credit card on
// file to activate even for free-tier usage; B2's free tier does not.
// Swapping providers only touches this file plus env var names, since both
// are S3-compatible — no other code depends on the provider.
/**
 * Non-throwing check used by the Site Tracker's dev-disk fallback
 * (src/lib/tracker-storage.ts, site-tracker-plan.md section 5: "if B2
 * credentials are blank and NODE_ENV !== production, store to local disk").
 */
export function isB2Configured(): boolean {
  return Boolean(
    process.env.B2_ENDPOINT && process.env.B2_KEY_ID && process.env.B2_APPLICATION_KEY && process.env.B2_BUCKET_NAME
  );
}

function requireB2Config() {
  const endpoint = process.env.B2_ENDPOINT;
  const keyId = process.env.B2_KEY_ID;
  const applicationKey = process.env.B2_APPLICATION_KEY;
  const bucketName = process.env.B2_BUCKET_NAME;

  if (!endpoint || !keyId || !applicationKey || !bucketName) {
    throw new Error(
      "B2 storage is not configured — set B2_ENDPOINT, B2_KEY_ID, B2_APPLICATION_KEY, B2_BUCKET_NAME in .env."
    );
  }
  // The B2 console's displayed endpoint omits the protocol (e.g.
  // "s3.us-east-005.backblazeb2.com"), but the S3 SDK requires a full URL.
  const normalizedEndpoint = endpoint.startsWith("http") ? endpoint : `https://${endpoint}`;
  return { endpoint: normalizedEndpoint, keyId, applicationKey, bucketName };
}

let client: S3Client | undefined;

function getClient(endpoint: string, keyId: string, applicationKey: string): S3Client {
  if (client) return client;
  client = new S3Client({
    region: "auto",
    endpoint,
    credentials: { accessKeyId: keyId, secretAccessKey: applicationKey },
  });
  return client;
}

/**
 * Uploads a file to the B2 bucket. Called from server actions with a Buffer
 * read from FormData — Phase 1 documents (agreements, drawings, photos)
 * comfortably fit a server action's body, so this skips the extra complexity
 * of a browser-side presigned-upload flow.
 */
export async function uploadDocument(params: {
  key: string;
  body: Buffer;
  contentType: string;
}): Promise<void> {
  const { endpoint, keyId, applicationKey, bucketName } = requireB2Config();
  await getClient(endpoint, keyId, applicationKey).send(
    new PutObjectCommand({
      Bucket: bucketName,
      Key: params.key,
      Body: params.body,
      ContentType: params.contentType,
    })
  );
}

/**
 * Presigned PUT URL for a browser to upload straight to B2 (plan.md
 * section 16: "phone -> B2 directly through a presigned upload URL", never
 * proxied through a Next.js route — Vercel request bodies are capped around
 * 4.5MB, which a phone video would exceed). Short expiry (5 minutes, same as
 * the download URL below) since the client is expected to start the upload
 * immediately after requesting this.
 */
export async function getSupervisorUploadUrl(params: {
  key: string;
  contentType: string;
}): Promise<string> {
  const { endpoint, keyId, applicationKey, bucketName } = requireB2Config();
  const command = new PutObjectCommand({
    Bucket: bucketName,
    Key: params.key,
    ContentType: params.contentType,
  });
  return getSignedUrl(getClient(endpoint, keyId, applicationKey), command, {
    expiresIn: 60 * 5,
  });
}

/**
 * Builds a `Content-Disposition` value that can't be broken out of by a
 * malicious original filename (e.g. one containing `"` or control
 * characters): the quoted `filename` fallback is stripped to safe ASCII, and
 * the RFC 5987 `filename*` form carries the real (possibly non-ASCII) name
 * for clients that support it.
 *
 * B2's own `b2-content-disposition` validator is stricter than RFC 6266 — it
 * rejects punctuation like `(` `)` `,` even inside the quoted `filename`
 * param instead of treating quoted-string as opaque. So the ASCII fallback
 * is restricted to a conservative token-safe charset, not just "printable
 * ASCII minus quote/backslash".
 *
 * The `filename*` (RFC 5987) part needs its own escaping on top of
 * `encodeURIComponent`: JS's `encodeURIComponent` follows the old RFC 2396
 * unreserved set and leaves `! * ' ( )` un-escaped, so a literal `(` from
 * the original filename survives into the header value and trips the same
 * B2 validator even there.
 */
function buildContentDisposition(fileName: string): string {
  const asciiFallback = fileName.replace(/[^a-zA-Z0-9 ._-]/g, "_");
  const rfc5987Encoded = encodeURIComponent(fileName).replace(
    /[!'()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`
  );
  return `attachment; filename="${asciiFallback}"; filename*=UTF-8''${rfc5987Encoded}`;
}

/**
 * Generates a time-limited signed download URL (NFR-05: "No public bucket
 * URLs for restricted documents"). Never persist this URL — the schema
 * comment on Document.fileKey is explicit that it's generated fresh on
 * every download so access stays controlled.
 */
export async function getDocumentDownloadUrl(key: string, fileName: string): Promise<string> {
  const { endpoint, keyId, applicationKey, bucketName } = requireB2Config();
  const command = new GetObjectCommand({
    Bucket: bucketName,
    Key: key,
    ResponseContentDisposition: buildContentDisposition(fileName),
  });
  return getSignedUrl(getClient(endpoint, keyId, applicationKey), command, {
    expiresIn: 60 * 5,
  });
}

/**
 * Builds the B2 object key for a new upload — scoped by project and category
 * so the bucket stays organized (mirrors the Document Vault folder taxonomy,
 * SRD section 5) and a project's files are trivially identifiable together.
 * The random UUID (not a timestamp) guarantees the key can't collide with an
 * existing object and silently overwrite it, even under concurrent uploads.
 */
export function buildDocumentKey(params: {
  projectId: string;
  category: string;
  fileName: string;
}): string {
  const safeName = params.fileName.replace(/[^a-zA-Z0-9._-]/g, "_");
  return `${params.projectId}/${params.category}/${randomUUID()}-${safeName}`;
}

/**
 * Complaint attachment key — same `{projectId}/...` prefix convention as
 * `buildDocumentKey`, own subfolder since a complaint attachment isn't part
 * of the Document Vault's category taxonomy.
 */
export function buildComplaintAttachmentKey(params: { projectId: string; fileName: string }): string {
  const safeName = params.fileName.replace(/[^a-zA-Z0-9._-]/g, "_");
  return `${params.projectId}/complaints/${randomUUID()}-${safeName}`;
}

/**
 * plan.md section 17: onboarding files (KYC, payment receipts) must NOT
 * share the Document vault's `{projectId}/...` key space — the project may
 * not exist yet, and these files need a much tighter access rule. Own prefix
 * per the section's own instruction: `onboarding/{onboardingId}/...`.
 */
export function buildOnboardingFileKey(params: {
  onboardingId: string;
  kind: string;
  fileName: string;
}): string {
  const safeName = params.fileName.replace(/[^a-zA-Z0-9._-]/g, "_");
  return `onboarding/${params.onboardingId}/${params.kind}/${randomUUID()}-${safeName}`;
}

/**
 * Downloads an object's full bytes — used by the malware-scan step
 * (src/lib/malware-scan/) right after a presigned-PUT upload
 * lands in B2, since the server never sees the bytes during the upload
 * itself (that's the whole point of a presigned PUT — see section 16's own
 * note on why uploads don't proxy through a Next.js route). Onboarding files
 * are capped at 10MB (P1-04), so a full synchronous download here is cheap.
 */
export async function getObjectBuffer(key: string): Promise<Buffer> {
  const { endpoint, keyId, applicationKey, bucketName } = requireB2Config();
  const result = await getClient(endpoint, keyId, applicationKey).send(
    new GetObjectCommand({ Bucket: bucketName, Key: key })
  );
  const byteArray = await result.Body?.transformToByteArray();
  if (!byteArray) throw new Error(`Object body empty for key: ${key}`);
  return Buffer.from(byteArray);
}

/**
 * Site Tracker evidence key (site-tracker-plan.md section 5):
 * `site-tracker/<siteId>/<stepId>/<uuid>.<ext>`. The extension comes from
 * the already-validated mimeType (src/lib/tracker-evidence-rules.ts), never
 * the client's own filename.
 */
export function buildTrackerEvidenceKey(params: { siteId: string; stepId: string; extension: string }): string {
  return `site-tracker/${params.siteId}/${params.stepId}/${randomUUID()}.${params.extension}`;
}

/**
 * Presigned PUT URL for the Site Tracker's evidence upload (section 5: phone
 * -> B2 directly, never proxied through a Next.js route — the same reason as
 * getSupervisorUploadUrl above, just a wider expiry since a 100MB video on a
 * site's phone signal can take a while to start).
 */
export async function getTrackerEvidenceUploadUrl(params: { key: string; contentType: string }): Promise<string> {
  const { endpoint, keyId, applicationKey, bucketName } = requireB2Config();
  const command = new PutObjectCommand({ Bucket: bucketName, Key: params.key, ContentType: params.contentType });
  return getSignedUrl(getClient(endpoint, keyId, applicationKey), command, { expiresIn: 60 * 10 });
}

/**
 * Presigned GET for viewing evidence inline (gallery lightbox/video player)
 * — no Content-Disposition override, unlike getDocumentDownloadUrl, since
 * this is meant to render in an <img>/<video> tag, not download as an
 * attachment.
 */
export async function getTrackerEvidenceViewUrl(params: { key: string }): Promise<string> {
  const { endpoint, keyId, applicationKey, bucketName } = requireB2Config();
  const command = new GetObjectCommand({ Bucket: bucketName, Key: params.key });
  return getSignedUrl(getClient(endpoint, keyId, applicationKey), command, { expiresIn: 60 * 5 });
}

/**
 * Confirm step (section 5): "Server HEADs the object to verify it exists and
 * the size matches." Returns null on any failure (object missing, wrong
 * key, etc.) rather than throwing — the confirm route turns that into a
 * clear 4xx instead of a 500.
 */
export async function headTrackerEvidenceObject(params: { key: string }): Promise<{ sizeBytes: number } | null> {
  const { endpoint, keyId, applicationKey, bucketName } = requireB2Config();
  try {
    const result = await getClient(endpoint, keyId, applicationKey).send(
      new HeadObjectCommand({ Bucket: bucketName, Key: params.key })
    );
    return { sizeBytes: result.ContentLength ?? 0 };
  } catch {
    return null;
  }
}

/** Deletes the underlying object when an evidence row is deleted, so a removed photo/video doesn't linger in the bucket indefinitely. */
export async function deleteTrackerEvidenceObject(params: { key: string }): Promise<void> {
  const { endpoint, keyId, applicationKey, bucketName } = requireB2Config();
  await getClient(endpoint, keyId, applicationKey).send(new DeleteObjectCommand({ Bucket: bucketName, Key: params.key }));
}

/**
 * The supervisor Android app (android-app/, built by .github/workflows/android-apk.yml) is published to the same bucket so
 * fraterniti.one/app can hand out a link that does not need a GitHub login. `version.json` is `{ "versionCode": n, "versionName": "x" }`.
 */
const APK_FILES = {
  live: { apk: "apk/latest.apk", version: "apk/version.json", fileName: "Fraterniti-Tracker.apk" },
  /** The demo copy (laptop + preview database), built by .github/workflows/android-demo-apk.yml for /demo-app. */
  demo: { apk: "apk/demo.apk", version: "apk/demo-version.json", fileName: "Fraterniti-DEMO.apk" },
} as const;
export type ApkChannel = keyof typeof APK_FILES;

/** Short-lived download link for the current APK (forces a download with a clear file name). */
export async function getApkDownloadUrl(channel: ApkChannel = "live"): Promise<string> {
  const { endpoint, keyId, applicationKey, bucketName } = requireB2Config();
  const command = new GetObjectCommand({ Bucket: bucketName, Key: APK_FILES[channel].apk, ResponseContentDisposition: `attachment; filename="${APK_FILES[channel].fileName}"`, ResponseContentType: "application/vnd.android.package-archive" });
  return getSignedUrl(getClient(endpoint, keyId, applicationKey), command, { expiresIn: 60 * 10 });
}

/** Newest published app version, or null when nothing is published yet / storage is not configured (never throws). */
export async function getApkVersion(channel: ApkChannel = "live"): Promise<{ versionCode: number; versionName: string } | null> {
  if (!isB2Configured()) return null;
  try {
    const parsed = JSON.parse((await getObjectBuffer(APK_FILES[channel].version)).toString("utf8")) as { versionCode?: unknown; versionName?: unknown };
    if (typeof parsed.versionCode !== "number" || !Number.isInteger(parsed.versionCode) || parsed.versionCode < 1) return null;
    return { versionCode: parsed.versionCode, versionName: typeof parsed.versionName === "string" ? parsed.versionName.slice(0, 20) : "" };
  } catch {
    return null;
  }
}
