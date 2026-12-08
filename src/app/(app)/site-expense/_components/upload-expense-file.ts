"use client";

import { prepareItemPhoto, ImagePrepareError } from "@/lib/image-resize";
import { validateExpenseFile, type ExpenseFileKindValue } from "@/lib/site-expense-files-rules";

export type UploadedExpenseFile = {
  storageKey: string;
  fileName: string;
  mimeType: string;
  size: number;
  /** The (possibly shrunk) bytes that were uploaded, for a local preview. */
  blob: Blob;
};

function putWithProgress(url: string, body: Blob, contentType: string, onProgress: (pct: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.setRequestHeader("Content-Type", contentType);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 100));
    };
    xhr.onload = () =>
      xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error(`Upload failed (status ${xhr.status}).`));
    xhr.onerror = () => reject(new Error("Upload failed. Check your internet connection and try again."));
    xhr.send(body);
  });
}

/**
 * Browser side of the direct upload: shrink photos (phone pictures are huge),
 * presign, PUT with progress. For a PROOF the caller then POSTs /confirm; a
 * BILL is attached when the expense form is submitted.
 */
export async function uploadExpenseFile(params: {
  kind: ExpenseFileKindValue;
  expenseId?: string;
  file: File;
  onProgress: (pct: number) => void;
}): Promise<UploadedExpenseFile> {
  let blob: Blob = params.file;
  let fileName = params.file.name;
  let mimeType = params.file.type;

  // Photos are shrunk to a ~1600 px JPEG first (faster on a weak connection). PDFs go as they are.
  if (mimeType.startsWith("image/")) {
    try {
      blob = await prepareItemPhoto(params.file);
    } catch (err) {
      if (err instanceof ImagePrepareError) throw new Error(err.message);
      throw err;
    }
    mimeType = "image/jpeg";
    fileName = fileName.replace(/\.[^.]+$/, "") + ".jpg";
  }

  const check = validateExpenseFile({ kind: params.kind, mimeType, sizeBytes: blob.size });
  if (!check.ok) throw new Error(check.error);

  const presignRes = await fetch("/api/site-expense/files/presign", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ kind: params.kind, expenseId: params.expenseId, fileName, mimeType, size: blob.size }),
  });
  const presign = (await presignRes.json()) as { uploadUrl?: string; storageKey?: string; error?: string };
  if (!presignRes.ok || !presign.uploadUrl || !presign.storageKey) {
    throw new Error(presign.error ?? "Could not start the upload.");
  }

  await putWithProgress(presign.uploadUrl, blob, mimeType, params.onProgress);
  return { storageKey: presign.storageKey, fileName, mimeType, size: blob.size, blob };
}
