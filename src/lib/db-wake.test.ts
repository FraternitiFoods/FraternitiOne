import { describe, it, expect, vi } from "vitest";
import { isTransientDbError, wakeWithRetry } from "./db-wake";

const transient = () => Object.assign(new Error("Can't reach database server at `ep-x`"), { code: "P1001" });

describe("isTransientDbError", () => {
  it("recognises Prisma connection codes and messages", () => {
    expect(isTransientDbError(transient())).toBe(true);
    expect(isTransientDbError({ errorCode: "P1017" })).toBe(true);
    expect(isTransientDbError(new Error("Server has closed the connection."))).toBe(true);
  });
  it("does not treat logic/data errors as transient", () => {
    expect(isTransientDbError(Object.assign(new Error("Unique constraint failed"), { code: "P2002" }))).toBe(false);
    expect(isTransientDbError(new Error("boom"))).toBe(false);
    expect(isTransientDbError(null)).toBe(false);
  });
});

describe("wakeWithRetry", () => {
  const sleep = vi.fn(async () => {});

  it("returns without retrying when the probe works", async () => {
    const probe = vi.fn(async () => 1);
    await wakeWithRetry(probe, { sleep });
    expect(probe).toHaveBeenCalledTimes(1);
  });

  it("retries a transient error and succeeds", async () => {
    const probe = vi.fn().mockRejectedValueOnce(transient()).mockRejectedValueOnce(transient()).mockResolvedValueOnce(1);
    await wakeWithRetry(probe, { sleep });
    expect(probe).toHaveBeenCalledTimes(3);
  });

  it("never retries a non-transient error", async () => {
    const err = Object.assign(new Error("Unique constraint failed"), { code: "P2002" });
    const probe = vi.fn().mockRejectedValue(err);
    await expect(wakeWithRetry(probe, { sleep })).rejects.toBe(err);
    expect(probe).toHaveBeenCalledTimes(1);
  });

  it("throws the original error after the attempts run out", async () => {
    const err = transient();
    const probe = vi.fn().mockRejectedValue(err);
    await expect(wakeWithRetry(probe, { sleep })).rejects.toBe(err);
    expect(probe).toHaveBeenCalledTimes(3);
  });

  it("stops early when the time budget is spent (a slow first attempt)", async () => {
    let t = 0;
    const err = transient();
    const probe = vi.fn(async () => {
      t += 10_000; // the attempt itself burned the whole budget (connect timeout)
      throw err;
    });
    await expect(wakeWithRetry(probe, { sleep, now: () => t })).rejects.toBe(err);
    expect(probe).toHaveBeenCalledTimes(1);
  });
});
