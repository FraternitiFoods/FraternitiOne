import { beforeEach, describe, expect, it, vi } from "vitest";

// The route's own rules (auth, role, size, real-JPEG check, rate limit, selfie required) with the DB/storage mocked.
const state = vi.hoisted(() => ({ user: null as null | { id: string; role: string }, selfieRequired: true }));
const record = vi.hoisted(() => vi.fn());
const put = vi.hoisted(() => vi.fn(async () => undefined));
const del = vi.hoisted(() => vi.fn(async () => undefined));

vi.mock("@/lib/session", () => ({ getCurrentUser: async () => state.user }));
vi.mock("@/lib/db", () => ({ ensureDbAwake: async () => undefined, db: {} }));
vi.mock("@/lib/attendance/settings", () => ({ getAttendanceSettings: async () => ({ selfieRequired: state.selfieRequired }) }));
vi.mock("@/lib/attendance/record-event", () => ({ recordAttendanceEvent: record }));
vi.mock("@/lib/attendance/photo-storage", () => ({
  buildAttendancePhotoKey: () => "attendance/2026-12/00000000-0000-4000-8000-000000000000.jpg",
  thumbKeyOf: (k: string) => k.replace(".jpg", "-t.jpg"),
  putAttendancePhoto: put,
  deleteAttendancePhoto: del,
}));

import { POST } from "./route";

const KEY = "11111111-1111-4111-8111-111111111111";
const jpeg = (size = 1000) => new File([Uint8Array.from({ length: size }, (_, i) => (i < 3 ? [0xff, 0xd8, 0xff][i] : 1))], "s.jpg", { type: "image/jpeg" });

function req(fields: Record<string, string | File>, headers: Record<string, string> = {}) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return new Request("http://localhost/api/attendance/event", { method: "POST", body: fd, headers }) as never;
}
const good = (over: Record<string, string | File> = {}) => ({ type: "CHECK_IN", siteId: "s1", idempotencyKey: KEY, lat: "26.84", lng: "80.94", accuracy: "10", deviceId: "device-aaaaaaaaaaaaaaaa", photo: jpeg(), ...over });

beforeEach(() => {
  state.user = { id: "u1", role: "SITE_SUPERVISOR" };
  state.selfieRequired = true;
  record.mockReset().mockResolvedValue({ ok: true, duplicate: false, eventId: "e1", dayId: "d1", serverTime: new Date("2026-12-16T04:11:00Z"), flags: [] });
  put.mockClear();
  del.mockClear();
});

describe("POST /api/attendance/event", () => {
  it("401 without a login, 403 for a role outside Attendance", async () => {
    state.user = null;
    expect((await POST(req(good()))).status).toBe(401);
    state.user = { id: "u2", role: "FRANCHISEE" };
    expect((await POST(req(good()))).status).toBe(403);
    expect(record).not.toHaveBeenCalled();
  });

  it("saves a good capture and answers with the IST time", async () => {
    const res = await POST(req(good()));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, time: "09:41", type: "CHECK_IN" });
    expect(put).toHaveBeenCalledTimes(1);
    expect(record.mock.calls[0][0]).toMatchObject({ userId: "u1", siteId: "s1", type: "CHECK_IN", point: { lat: 26.84, lng: 80.94 }, photoNotLive: false });
  });

  it("rejects a photo that is too big (413) or not really a JPEG (400) before storing anything", async () => {
    expect((await POST(req(good({ photo: jpeg(600 * 1024) })))).status).toBe(413);
    const png = new File([Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3])], "s.jpg", { type: "image/jpeg" });
    expect((await POST(req(good({ photo: png })))).status).toBe(400);
    expect(put).not.toHaveBeenCalled();
    expect(record).not.toHaveBeenCalled();
  });

  it("needs a selfie when the setting says so, not when it is off", async () => {
    const { photo: _drop, ...noPhoto } = good();
    void _drop;
    expect((await POST(req(noPhoto))).status).toBe(400);
    state.selfieRequired = false;
    expect((await POST(req(noPhoto))).status).toBe(200);
  });

  it("400 on a bad type or idempotency key", async () => {
    expect((await POST(req(good({ type: "CHECK_SIDEWAYS" })))).status).toBe(400);
    expect((await POST(req(good({ idempotencyKey: "nope" })))).status).toBe(400);
  });

  it("maps refusals to plain messages and removes the orphan photo", async () => {
    record.mockResolvedValue({ ok: false, code: "DIFFERENT_PHONE", message: "Ye aapka registered phone nahi hai. Admin se baat karo." });
    const res = await POST(req(good()));
    expect(res.status).toBe(403);
    expect((await res.json()).message).toContain("registered phone");
    expect(del).toHaveBeenCalledTimes(1);
  });

  it("a retry (duplicate key) succeeds and drops the second upload", async () => {
    record.mockResolvedValue({ ok: true, duplicate: true, eventId: "e1", dayId: "d1", serverTime: new Date("2026-12-16T04:11:00Z"), flags: [] });
    expect((await POST(req(good()))).status).toBe(200);
    expect(del).toHaveBeenCalledTimes(1);
  });

  it("429 after 15 taps a minute from one user", async () => {
    state.user = { id: "burst-user", role: "SITE_SUPERVISOR" };
    let last = 200;
    for (let i = 0; i < 16; i++) last = (await POST(req(good()))).status;
    expect(last).toBe(429);
  });
});
