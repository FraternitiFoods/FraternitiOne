import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { revalidatePath } from "next/cache";
import { checkFormSecret } from "@/lib/site-expense/form-secret";
import { ingestSubmission } from "@/lib/site-expense/service-ingest";

const MAX_BODY_BYTES = 200_000;

/**
 * Google Forms -> website. The Apps Script POSTs every response here (shared secret header). The raw payload
 * is stored first and processed second, and the same response id twice never makes two entries. HTTP 200 means
 * "stored" - including a response that could not be turned into an entry yet (e.g. site not found): that one
 * shows on the dashboard and can be fixed there, so the script must not resend it forever.
 */
export async function POST(request: NextRequest) {
  const auth = checkFormSecret(request.headers.get("x-site-expense-secret"));
  if (auth === "not-configured") return NextResponse.json({ error: "Form endpoint is not configured." }, { status: 503 });
  if (auth === "bad") return NextResponse.json({ error: "Unauthorized." }, { status: 401 });

  const text = await request.text();
  if (text.length > MAX_BODY_BYTES) return NextResponse.json({ error: "Body too large." }, { status: 413 });
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }
  try {
    const r = await ingestSubmission(raw);
    revalidatePath("/site-expense", "layout");
    return NextResponse.json({ ok: true, ...r });
  } catch (e) {
    if (e instanceof Error && /missing or wrong/.test(e.message)) return NextResponse.json({ error: e.message }, { status: 400 });
    console.error("site-expense ingest failed:", e);
    return NextResponse.json({ error: "Server error - retry later." }, { status: 500 });
  }
}
