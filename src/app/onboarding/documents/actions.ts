"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { writeAuditEvent } from "@/lib/audit";
import { getSupervisorUploadUrl, buildOnboardingFileKey, getObjectBuffer } from "@/lib/storage";
import { getMalwareScanner } from "@/lib/malware-scan";
import { isJpeg } from "@/lib/item-photo";
import { extractJsonFromFile, isGeminiConfigured } from "@/lib/gemini";
import { ID_EXTRACT_PROMPTS, parseIdExtraction } from "@/lib/onboarding/id-extract";
import { after } from "next/server";
import { encryptPan } from "@/lib/onboarding/pan-encryption";
import { transitionReview } from "@/lib/onboarding/state";
import { requiredKycFileKinds } from "@/lib/onboarding/kyc-requirements";
import { recomputeOnboardingStatus } from "@/lib/onboarding/recompute";
import type { CurrentUser } from "@/lib/session";
import { createHash } from "node:crypto";
import type { OnboardingFileKind, Prisma } from "@prisma/client";

// P1-04: KYC files (and receipts) capped at 10MB.
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
const ALLOWED_MIME_TYPES = ["application/pdf", "image/jpeg", "image/png"];
// Aadhaar card is accepted as JPG/JPEG only (manager decision 2026-12-21).
const AADHAAR_JPEG_ONLY_ERROR = "Aadhaar card must be a JPG/JPEG image.";

async function requireOwnOnboarding(): Promise<{ user: CurrentUser; onboardingId: string }> {
  const user = await requireUser();
  if (user.role !== "FRANCHISEE") throw new Error("Not authorized.");
  const onboarding = await db.storeOnboarding.findUnique({
    where: { franchiseeUserId: user.id },
    select: { id: true },
  });
  if (!onboarding) throw new Error("Not authorized.");
  return { user, onboardingId: onboarding.id };
}

export type PresignResult = { error: string } | { uploadUrl: string; key: string };

/** Step 1: validate + issue a presigned B2 PUT URL for a KYC file or payment receipt. */
export async function getPresignedOnboardingUpload(input: {
  kind: OnboardingFileKind;
  fileName: string;
  fileSize: number;
  contentType: string;
}): Promise<PresignResult> {
  const { onboardingId } = await requireOwnOnboarding();

  if (input.fileSize > MAX_UPLOAD_BYTES) {
    return { error: "File is too large (max 10MB)." };
  }
  if (!ALLOWED_MIME_TYPES.includes(input.contentType)) {
    return { error: "Only PDF, JPG or PNG files are accepted." };
  }
  if (input.kind === "AADHAAR" && input.contentType !== "image/jpeg") {
    return { error: AADHAAR_JPEG_ONLY_ERROR };
  }

  const key = buildOnboardingFileKey({ onboardingId, kind: input.kind, fileName: input.fileName });
  const uploadUrl = await getSupervisorUploadUrl({ key, contentType: input.contentType });
  return { uploadUrl, key };
}

/**
 * Pre-fills the KYC text fields from a freshly uploaded PAN / Aadhaar file.
 * Best effort: any failure (no key, quota, unreadable photo) is only logged and
 * the franchisee types the details as before. Only valid values are saved and
 * they overwrite older ones; fields Gemini couldn't read are left untouched.
 */
async function autofillKycFromFile(
  onboardingId: string,
  kind: OnboardingFileKind,
  buffer: Buffer,
  mimeType: string
) {
  if ((kind !== "PAN" && kind !== "AADHAAR") || !isGeminiConfigured()) return;
  try {
    const onboarding = await db.storeOnboarding.findUniqueOrThrow({
      where: { id: onboardingId },
      select: { entityType: true, kycStatus: true },
    });
    // Companies have no Aadhaar fields; a submitted/accepted KYC must not change.
    if (kind === "AADHAAR" && onboarding.entityType !== "INDIVIDUAL") return;
    if (onboarding.kycStatus !== "MISSING" && onboarding.kycStatus !== "CHANGES_REQUESTED") return;

    const raw = await extractJsonFromFile({ buffer, mimeType, instruction: ID_EXTRACT_PROMPTS[kind] });
    const found = parseIdExtraction(kind, raw);
    if (Object.keys(found).length === 0) return;

    await db.kycSubmission.update({
      where: { onboardingId },
      data: {
        panNumberEncrypted: found.panNumber ? encryptPan(found.panNumber) : undefined,
        panName: found.panName,
        aadhaarHolderName: found.aadhaarHolderName,
        aadhaarLast4: found.aadhaarLast4,
      },
    });
  } catch (err) {
    console.error(`KYC auto-fill failed for onboarding ${onboardingId} (${kind}):`, err);
  }
}

async function recordOnboardingFile(
  tx: Prisma.TransactionClient,
  user: CurrentUser,
  onboardingId: string,
  input: { kind: OnboardingFileKind; key: string; fileName: string; fileSize: number; contentType: string }
) {
  const previous = await tx.onboardingFile.findFirst({
    where: { onboardingId, kind: input.kind, supersededBy: null },
    orderBy: { version: "desc" },
  });

  const buffer = await getObjectBuffer(input.key);
  // The declared content type comes from the browser (file extension), so check the real bytes too.
  if (input.kind === "AADHAAR" && !isJpeg(buffer)) {
    throw new Error(AADHAAR_JPEG_ONLY_ERROR);
  }
  const sha256 = createHash("sha256").update(buffer).digest("hex");

  // `supersedesId` lives on the NEW row pointing back at the old one — the
  // old row's `supersededBy` is just the reverse of that same relation, so
  // creating this row is the only write needed to complete the version
  // chain (mirrors the Document vault's version-history shape, plan.md
  // section 4/17).
  //
  // scanStatus starts PENDING (schema default) rather than being resolved
  // inline: a real scanner call is a third-party HTTP request, and neither
  // vercel.json nor next.config.ts sets maxDuration anywhere, so this
  // Server Action runs on Vercel's unconfigured default timeout. The actual
  // scan runs in `after()` below, after the response is already sent.
  const file = await tx.onboardingFile.create({
    data: {
      onboardingId,
      kind: input.kind,
      version: (previous?.version ?? 0) + 1,
      supersedesId: previous?.id ?? null,
      b2Key: input.key,
      fileName: input.fileName,
      mimeType: input.contentType,
      sizeBytes: input.fileSize,
      sha256,
      uploadedById: user.id,
    },
  });

  await writeAuditEvent(tx, {
    actor: user,
    onboardingId,
    entityType: "OnboardingFile",
    entityId: file.id,
    action: "CREATE",
    newValue: { kind: file.kind, fileName: file.fileName, version: file.version, scanStatus: file.scanStatus },
    reference: `Uploaded by franchisee (version ${file.version})`,
  });

  after(async () => {
    try {
      const scan = await getMalwareScanner().scan(buffer, input.contentType);
      await db.onboardingFile.update({
        where: { id: file.id },
        data: { scanStatus: scan.status, scanError: scan.error },
      });
      if (scan.status === "CLEAN") {
        await autofillKycFromFile(onboardingId, input.kind, buffer, input.contentType);
      }
    } catch (err) {
      // after() runs post-response with nothing watching it — without this,
      // a scan or DB failure here leaves the file stuck at PENDING forever,
      // silently blocking KYC/payment review (the download route hard-blocks
      // on scanStatus !== "CLEAN"). Mark it ERROR so it's visible instead.
      console.error(`Malware scan failed for OnboardingFile ${file.id}:`, err);
      await db.onboardingFile
        .update({
          where: { id: file.id },
          data: { scanStatus: "ERROR", scanError: err instanceof Error ? err.message : "Scan failed." },
        })
        .catch((updateErr) => console.error(`Failed to record scan ERROR for OnboardingFile ${file.id}:`, updateErr));
    }
  });

  return file;
}

export type FinalizeResult = { error: string } | { success: true; scanStatus: string };

/** Step 2 for KYC files (PAN/AADHAAR/COMPANY_DOC/SIGNATORY_PROOF). */
export async function finalizeKycFileUpload(input: {
  kind: OnboardingFileKind;
  key: string;
  fileName: string;
  fileSize: number;
  contentType: string;
}): Promise<FinalizeResult> {
  const { user, onboardingId } = await requireOwnOnboarding();

  if (input.kind === "PAYMENT_RECEIPT") {
    return { error: "Use the payment form to upload a receipt." };
  }

  const onboarding = await db.storeOnboarding.findUniqueOrThrow({ where: { id: onboardingId } });
  if (onboarding.kycStatus !== "MISSING" && onboarding.kycStatus !== "CHANGES_REQUESTED") {
    return { error: "KYC is already submitted or accepted — files can't be changed right now." };
  }

  if (input.kind === "AADHAAR" && input.contentType !== "image/jpeg") {
    return { error: AADHAAR_JPEG_ONLY_ERROR };
  }

  let file;
  try {
    file = await db.$transaction(async (tx) => {
      return recordOnboardingFile(tx, user, onboardingId, input);
    });
  } catch (err) {
    if (err instanceof Error && err.message === AADHAAR_JPEG_ONLY_ERROR) return { error: err.message };
    throw err;
  }

  revalidatePath("/onboarding/documents");
  return { success: true, scanStatus: file.scanStatus };
}

const KycDetailsSchema = {
  panNumber: (v: FormDataEntryValue | null) => (typeof v === "string" ? v.trim().toUpperCase() : ""),
};

/** Saves the KYC text fields (never changes status — see submitKycForReview). */
export async function saveKycDetails(
  _prevState: { error?: string; success?: boolean } | undefined,
  formData: FormData
): Promise<{ error?: string; success?: boolean }> {
  const { user, onboardingId } = await requireOwnOnboarding();

  const onboarding = await db.storeOnboarding.findUniqueOrThrow({ where: { id: onboardingId } });
  if (onboarding.kycStatus !== "MISSING" && onboarding.kycStatus !== "CHANGES_REQUESTED") {
    return { error: "KYC is already submitted or accepted — details can't be changed right now." };
  }

  const panNumber = KycDetailsSchema.panNumber(formData.get("panNumber"));
  const panName = String(formData.get("panName") || "").trim();
  const aadhaarHolderName = String(formData.get("aadhaarHolderName") || "").trim();
  const aadhaarLast4 = String(formData.get("aadhaarLast4") || "").trim();
  const companyName = String(formData.get("companyName") || "").trim();
  const companyPan = String(formData.get("companyPan") || "").trim().toUpperCase();
  const authorisedSignatoryName = String(formData.get("authorisedSignatoryName") || "").trim();

  if (aadhaarLast4 && !/^\d{4}$/.test(aadhaarLast4)) {
    return { error: "Aadhaar last 4 digits must be exactly 4 digits." };
  }

  await db.$transaction(async (tx) => {
    await tx.kycSubmission.update({
      where: { onboardingId },
      data: {
        panNumberEncrypted: panNumber ? encryptPan(panNumber) : undefined,
        panName: panName || undefined,
        aadhaarHolderName: aadhaarHolderName || undefined,
        aadhaarLast4: aadhaarLast4 || undefined,
        companyName: companyName || undefined,
        companyPan: companyPan || undefined,
        authorisedSignatoryName: authorisedSignatoryName || undefined,
      },
    });
    await writeAuditEvent(tx, {
      actor: user,
      onboardingId,
      entityType: "KycSubmission",
      entityId: onboardingId,
      action: "UPDATE",
      reference: "Franchisee saved KYC details",
    });
  });

  revalidatePath("/onboarding/documents");
  return { success: true };
}

export type SubmitResult = { error?: string; success?: boolean };

/** Explicit "Submit for review" — checks every required file + field is present before transitioning. */
export async function submitKycForReview(): Promise<SubmitResult> {
  const { user, onboardingId } = await requireOwnOnboarding();

  const onboarding = await db.storeOnboarding.findUniqueOrThrow({
    where: { id: onboardingId },
    include: { kyc: true, files: { where: { supersededBy: null } } },
  });
  if (!onboarding.kyc) return { error: "Fill in your KYC details first." };
  if (onboarding.kycStatus !== "MISSING" && onboarding.kycStatus !== "CHANGES_REQUESTED") {
    return { error: "KYC has already been submitted." };
  }

  const requiredKinds = requiredKycFileKinds(onboarding.entityType);
  const uploadedKinds = new Set(onboarding.files.map((f) => f.kind));
  const missingKinds = requiredKinds.filter((k) => !uploadedKinds.has(k));
  if (missingKinds.length > 0) {
    return { error: `Missing required documents: ${missingKinds.join(", ")}.` };
  }

  const kyc = onboarding.kyc;
  // Individuals: PAN *or* Aadhaar. A proof counts only when its document AND
  // its details are both filled in; only the proofs that count are scan-checked,
  // so a stale failed upload of the other document doesn't block submission.
  const scanCheckedKinds = [...requiredKinds];
  if (onboarding.entityType === "INDIVIDUAL") {
    const panOk = uploadedKinds.has("PAN") && !!kyc.panNumberEncrypted && !!kyc.panName;
    const aadhaarOk = uploadedKinds.has("AADHAAR") && !!kyc.aadhaarHolderName && !!kyc.aadhaarLast4;
    if (!panOk && !aadhaarOk) {
      return {
        error:
          "Provide either PAN (card upload + number and name) or Aadhaar (card upload + name and last 4 digits).",
      };
    }
    if (panOk) scanCheckedKinds.push("PAN");
    if (aadhaarOk) scanCheckedKinds.push("AADHAAR");
  } else if (!kyc.panNumberEncrypted || !kyc.panName) {
    return { error: "PAN number and name are required." };
  }

  const infected = onboarding.files.find(
    (f) => scanCheckedKinds.includes(f.kind) && f.scanStatus === "INFECTED"
  );
  if (infected) {
    return { error: `${infected.kind} failed the malware scan — please re-upload a clean file.` };
  }
  const notClean = onboarding.files.find(
    (f) => scanCheckedKinds.includes(f.kind) && f.scanStatus !== "CLEAN"
  );
  if (notClean) {
    return { error: "One or more files are still being scanned — try again shortly." };
  }

  if (
    onboarding.entityType === "COMPANY" &&
    (!kyc.companyName || !kyc.companyPan || !kyc.authorisedSignatoryName)
  ) {
    return { error: "Company name, company PAN and authorised signatory are required." };
  }

  const nextStatus = transitionReview(onboarding.kycStatus, "SUBMIT");

  await db.$transaction(async (tx) => {
    await tx.kycSubmission.update({
      where: { onboardingId },
      data: { status: nextStatus, decisionReason: null },
    });
    await writeAuditEvent(tx, {
      actor: user,
      onboardingId,
      entityType: "KycSubmission",
      entityId: onboardingId,
      action: "UPDATE",
      oldValue: { status: onboarding.kycStatus },
      newValue: { status: nextStatus },
      reference: "Franchisee submitted KYC for review",
    });
    await recomputeOnboardingStatus(tx, onboardingId);
  });

  revalidatePath("/onboarding");
  revalidatePath("/onboarding/documents");
  return { success: true };
}

/** Payment: the receipt upload itself creates the review item (P1-05) — no separate submit step. */
export async function submitPaymentReceipt(input: {
  key: string;
  fileName: string;
  fileSize: number;
  contentType: string;
  declaredAmountRupees: number;
  paymentDate: string;
  mode: string;
  utr: string;
}): Promise<SubmitResult> {
  const { user, onboardingId } = await requireOwnOnboarding();

  const onboarding = await db.storeOnboarding.findUniqueOrThrow({
    where: { id: onboardingId },
    include: { payments: { select: { status: true, verifiedAmount: true } } },
  });
  if (onboarding.payments.some((p) => p.status === "SUBMITTED")) {
    return { error: "A payment submission is already under review." };
  }
  const totalVerifiedAmount = onboarding.payments.reduce((sum, p) => sum + (p.verifiedAmount ?? 0), 0);
  if (totalVerifiedAmount >= onboarding.expectedAmount) {
    return { error: "The full LOI fee has already been verified." };
  }

  const utr = input.utr.trim();
  const paymentDate = new Date(input.paymentDate);
  if (Number.isNaN(paymentDate.getTime())) {
    return { error: "Invalid payment date." };
  }
  if (!utr) {
    return { error: "UTR / transaction reference is required." };
  }
  const declaredAmount = Math.round(input.declaredAmountRupees * 100);

  await db.$transaction(async (tx) => {
    const file = await recordOnboardingFile(tx, user, onboardingId, {
      kind: "PAYMENT_RECEIPT",
      key: input.key,
      fileName: input.fileName,
      fileSize: input.fileSize,
      contentType: input.contentType,
    });

    const duplicateUtr = await tx.paymentSubmission.findFirst({
      where: { utr: { equals: utr, mode: "insensitive" }, onboardingId: { not: onboardingId } },
    });
    const flags: string[] = [];
    if (duplicateUtr) flags.push("DUPLICATE_UTR");
    if (declaredAmount !== onboarding.expectedAmount) flags.push("AMOUNT_MISMATCH");

    const payment = await tx.paymentSubmission.create({
      data: {
        onboardingId,
        declaredAmount,
        paymentDate,
        mode: input.mode,
        utr,
        receiptFileId: file.id,
        status: "SUBMITTED",
        flags,
        uploadedById: user.id,
      },
    });

    await writeAuditEvent(tx, {
      actor: user,
      onboardingId,
      entityType: "PaymentSubmission",
      entityId: payment.id,
      action: "CREATE",
      newValue: { declaredAmount, utr, mode: input.mode, flags },
      reference: "Franchisee submitted payment receipt",
    });

    await recomputeOnboardingStatus(tx, onboardingId);
  });

  revalidatePath("/onboarding");
  revalidatePath("/onboarding/documents");
  return { success: true };
}
