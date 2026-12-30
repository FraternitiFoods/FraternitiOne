import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ user: vi.fn(), version: vi.fn(), url: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/session", () => ({ getCurrentUser: m.user }));
vi.mock("@/lib/auth", () => ({ requireUser: vi.fn() }));
vi.mock("@/lib/storage", () => ({ getApkVersion: m.version, getApkDownloadUrl: m.url }));

import { GET } from "./route";

beforeEach(() => {
  vi.clearAllMocks();
  m.version.mockResolvedValue({ versionCode: 2, versionName: "1.1" });
  m.url.mockResolvedValue("https://storage.test/demo.apk");
});

describe("GET /api/demo-app/download", () => {
  it("is closed to everyone but an Admin", async () => {
    m.user.mockResolvedValue(null);
    expect((await GET()).status).toBe(401);
    m.user.mockResolvedValue({ role: "SITE_SUPERVISOR" });
    expect((await GET()).status).toBe(403);
    expect(m.url).not.toHaveBeenCalled();
  });
  it("hands an Admin the demo file, never the live one", async () => {
    m.user.mockResolvedValue({ role: "ADMIN" });
    const r = await GET();
    expect(r.headers.get("location")).toBe("https://storage.test/demo.apk");
    expect(m.version).toHaveBeenCalledWith("demo");
    expect(m.url).toHaveBeenCalledWith("demo");
  });
  it("404 until the first demo build", async () => {
    m.user.mockResolvedValue({ role: "ADMIN" });
    m.version.mockResolvedValue(null);
    expect((await GET()).status).toBe(404);
  });
});
