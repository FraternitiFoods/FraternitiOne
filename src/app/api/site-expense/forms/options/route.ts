import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { checkFormSecret } from "@/lib/site-expense/form-secret";
import { getFormOptions } from "@/lib/site-expense/service-ingest";

/** Dropdown data for the Google Forms script (same secret as ingest): sites and categories. */
export async function GET(request: NextRequest) {
  const auth = checkFormSecret(request.headers.get("x-site-expense-secret"));
  if (auth === "not-configured") return NextResponse.json({ error: "Form endpoint is not configured." }, { status: 503 });
  if (auth === "bad") return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  return NextResponse.json(await getFormOptions(), { headers: { "Cache-Control": "no-store" } });
}
