import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { requireSiteExpenseActor } from "@/lib/site-expense/access";
import { FILE_KINDS, buildFileKey, validateFile } from "@/lib/site-expense/files-rules";
import { getUploadTarget } from "@/lib/site-expense/storage";

const Body = z.object({
  kind: z.enum(FILE_KINDS as [string, ...string[]]),
  mimeType: z.string().min(1),
  size: z.number().int().positive(),
});

/** Step 1 of an upload: validate type / size, hand back a one-time target. Nothing is saved until /confirm. */
export async function POST(request: NextRequest) {
  try {
    await requireSiteExpenseActor();
  } catch {
    return NextResponse.json({ error: "Permission nahi hai." }, { status: 403 });
  }
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  const v = validateFile({ mimeType: parsed.data.mimeType, sizeBytes: parsed.data.size });
  if (!v.ok) return NextResponse.json({ error: v.error }, { status: 400 });
  const key = buildFileKey(parsed.data.kind as never, v.extension);
  const target = await getUploadTarget(key, parsed.data.mimeType);
  return NextResponse.json({ key, ...target });
}
