// Turns the checked-out Android app into the DEMO app: its own id (installs next to the real one), name, icon colour and address.
// Only .github/workflows/android-demo-apk.yml runs this, on a throwaway checkout. Never commit what it changes.
// Usage: node scripts/make-demo-app.mjs <android-app folder> <https address>
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const [dir, address] = process.argv.slice(2);
if (!dir || !address) throw new Error("Usage: make-demo-app.mjs <android-app folder> <https address>. Is the DEMO_APP_URL variable set on GitHub?");
const url = new URL(address);
if (url.protocol !== "https:") throw new Error("The demo address must start with https:// (camera and location need it).");
if (/(^|\.)fraterniti\.one$/.test(url.hostname)) throw new Error("The demo app must never open the live site.");

/** Replaces every match, and fails when there is none, so a changed file can not silently give a half-demo app. */
function edit(file, pattern, replacement) {
  const path = join(dir, file);
  const before = readFileSync(path, "utf8");
  const after = before.replace(pattern, replacement);
  if (after === before) throw new Error(`Nothing to change in ${file} for ${pattern}`);
  writeFileSync(path, after);
}

const configPath = join(dir, "capacitor.config.json");
const config = JSON.parse(readFileSync(configPath, "utf8"));
config.appId = "one.fraterniti.tracker.demo";
config.appName = "Fraterniti DEMO";
config.server = { ...config.server, url: url.origin, allowNavigation: [url.host] };
writeFileSync(configPath, JSON.stringify(config, null, 2));

edit("android/app/build.gradle", /applicationId "one\.fraterniti\.tracker"/, 'applicationId "one.fraterniti.tracker.demo"');
edit("android/app/src/main/res/values/strings.xml", />Fraterniti Tracker</g, ">Fraterniti DEMO<");
edit("android/app/src/main/res/values/strings.xml", />one\.fraterniti\.tracker</g, ">one.fraterniti.tracker.demo<");
edit("android/app/src/main/res/values/ic_launcher_background.xml", /#[0-9A-Fa-f]{6}/, "#F97316");
console.log(`Demo app opens ${url.origin}`);
