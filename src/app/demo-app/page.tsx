import type { Metadata } from "next";
import { requireAttendanceAdmin } from "@/lib/attendance/access";
import { getApkVersion } from "@/lib/storage";

export const metadata: Metadata = { title: "Fraterniti DEMO app", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

/** Download page of the DEMO app (Admin only, unlike /app): it opens the owner's laptop on the preview database, never the live site. */
export default async function DemoAppDownloadPage() {
  await requireAttendanceAdmin();
  const v = await getApkVersion("demo");
  return (
    <div className="flex min-h-screen items-start justify-center bg-orange-50 px-4 py-10">
      <div className="w-full max-w-md space-y-5 rounded-xl bg-card p-6 ring-1 ring-foreground/10">
        <div>
          <span className="rounded-full bg-orange-500 px-3 py-1 text-xs font-bold text-white">DEMO: TEST DATA ONLY</span>
          <h1 className="mt-3 text-xl font-semibold">Fraterniti DEMO</h1>
          <p className="text-sm text-muted-foreground">Supervisor app for testing (Android){v?.versionName ? ` · version ${v.versionName}` : ""}</p>
        </div>
        {v ? (
          <a href="/api/demo-app/download" className="block min-h-16 rounded-2xl bg-orange-600 px-6 py-5 text-center text-xl font-semibold text-white">Download demo app</a>
        ) : (
          <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Not built yet. Run &quot;Android DEMO APK&quot; in GitHub Actions first.</p>
        )}
        <ol className="list-decimal space-y-2 pl-5 text-sm">
          <li>It installs next to the real app, with an orange icon and the name &quot;Fraterniti DEMO&quot;.</li>
          <li>It only opens while the laptop runs <b>pnpm dev</b> and <b>ngrok</b>.</li>
          <li>If ngrok shows a warning page first, tap <b>Visit Site</b>.</li>
          <li>Log in with an account of the preview database. Attendance marked here never reaches the live system.</li>
        </ol>
      </div>
    </div>
  );
}
