import type { Metadata } from "next";
import { getApkVersion } from "@/lib/storage";

export const metadata: Metadata = { title: "Fraterniti Tracker app", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

/** Public download page for the supervisor Android app (no login: a supervisor opens this link on the phone before the app exists). */
export default async function AppDownloadPage() {
  const v = await getApkVersion();
  return (
    <div className="flex min-h-screen items-start justify-center bg-muted/30 px-4 py-10">
      <div className="w-full max-w-md space-y-5 rounded-xl bg-card p-6 ring-1 ring-foreground/10">
        <div>
          <h1 className="text-xl font-semibold">Fraterniti Tracker</h1>
          <p className="text-sm text-muted-foreground">Supervisor attendance app (Android){v?.versionName ? ` · version ${v.versionName}` : ""}</p>
        </div>

        {v ? (
          <a href="/api/app/download" className="block min-h-16 rounded-2xl bg-emerald-600 px-6 py-4 text-center text-xl font-semibold text-white">
            Download app
            <span className="block text-sm font-normal">ऐप डाउनलोड करो</span>
          </a>
        ) : (
          <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">App abhi available nahi hai. Admin se baat karo. / The app is not available yet.</p>
        )}

        <ol className="list-decimal space-y-2 pl-5 text-sm">
          <li>Download dabao, file khulne par <b>Open</b> / <b>Install</b> dabao. <span className="text-muted-foreground">Tap Download, then Open / Install.</span></li>
          <li>Agar phone &quot;is source se install allow nahi&quot; bole, <b>Settings</b> dabao aur <b>Allow from this source</b> ON karo, phir back. <span className="text-muted-foreground">If asked, allow installs from this source.</span></li>
          <li>Agar &quot;Play Protect&quot; ka warning aaye, <b>More details &gt; Install anyway</b> ya <b>Install without scanning</b> dabao. <span className="text-muted-foreground">If Play Protect warns, choose Install anyway.</span></li>
          <li>App kholo, apne mobile/email se login karo. Baaki setup app khud karwayegi. <span className="text-muted-foreground">Open the app and sign in; it guides the rest.</span></li>
        </ol>
        <p className="text-xs text-muted-foreground">Purana Fraterniti Tracker app ho to pehle use uninstall karo (sirf is baar). / If an older Fraterniti Tracker is installed, uninstall it first (this one time only).</p>
      </div>
    </div>
  );
}
