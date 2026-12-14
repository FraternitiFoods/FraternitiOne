import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { requireSiteExpenseActor } from "@/lib/site-expense/access";
import { isOwnFileKey, validateFile } from "@/lib/site-expense/files-rules";
import { SiteExpError } from "@/lib/site-expense/service-core";
import { updateContract } from "@/lib/site-expense/service-contracts";
import { addEntryProof, addTokenProof } from "@/lib/site-expense/service-token";
import { verifyUploaded } from "@/lib/site-expense/storage";

const Common = { key: z.string().min(1), fileName: z.string().min(1).max(200), mimeType: z.string().min(1), size: z.number().int().positive() };
const Body = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("entry-proof"), ...Common, entryId: z.string().min(1) }),
  z.object({ kind: z.literal("token-proof"), ...Common, day: z.string().min(1), rowKey: z.string().min(1).max(100) }),
  z.object({ kind: z.literal("contract-letter"), ...Common, contractId: z.string().min(1) }),
]);

/** Step 2: the browser has PUT the file. Verify it really landed, then record it (and log it). */
export async function POST(request: NextRequest) {
  let actor;
  try {
    actor = await requireSiteExpenseActor();
  } catch {
    return NextResponse.json({ error: "Permission nahi hai." }, { status: 403 });
  }
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  const b = parsed.data;
  if (!isOwnFileKey(b.key, b.kind) || !validateFile({ mimeType: b.mimeType, sizeBytes: b.size }).ok) {
    return NextResponse.json({ error: "Invalid file." }, { status: 400 });
  }
  if (!(await verifyUploaded(b.key, b.size))) return NextResponse.json({ error: "Upload poora nahi hua - dobara try karo." }, { status: 400 });
  try {
    let id: string | null = null;
    if (b.kind === "entry-proof") id = await addEntryProof({ entryId: b.entryId, storageKey: b.key, fileName: b.fileName, mimeType: b.mimeType, sizeBytes: b.size }, actor);
    else if (b.kind === "token-proof") id = await addTokenProof({ day: b.day, rowKey: b.rowKey, storageKey: b.key, fileName: b.fileName, mimeType: b.mimeType, sizeBytes: b.size }, actor);
    else await updateContract(b.contractId, { letter: { storageKey: b.key, fileName: b.fileName } }, actor);
    revalidatePath("/site-expense", "layout");
    return NextResponse.json({ ok: true, id });
  } catch (e) {
    if (e instanceof SiteExpError) return NextResponse.json({ error: e.message }, { status: 400 });
    throw e;
  }
}
