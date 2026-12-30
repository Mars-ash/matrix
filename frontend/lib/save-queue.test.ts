import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "./api-client";
import { saveQueue } from "./save-queue";

const ok = () => vi.fn().mockResolvedValue({});
const tick = (ms = 0) => vi.advanceTimersByTimeAsync(ms);
const edit = (run: ReturnType<typeof ok>, key = "entry:e1:text") =>
  saveQueue.save({ label: "Teks", entities: ["r1", "e1"], key, delayMs: 800, run });
const action = (run: ReturnType<typeof ok>, extra: object = {}) =>
  saveQueue.save({ label: "Aksi", entities: ["r1"], run, ...extra });

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  saveQueue.reset();
});
afterEach(() => vi.useRealTimers());

describe("waiting for typing to stop", () => {
  it("sends only the latest change, 800 ms after the last one", async () => {
    const first = ok();
    const second = ok();
    edit(first);
    await tick(500);
    edit(second);
    await tick(799);
    expect(second).not.toHaveBeenCalled();
    await tick(1);
    expect(second).toHaveBeenCalledTimes(1);
    expect(first).not.toHaveBeenCalled();
    expect(saveQueue.status("r1")).toBe("saved");
  });

  it("sends at once when flushed", async () => {
    const run = ok();
    edit(run);
    saveQueue.flush();
    await tick();
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("sends pending edits before a later action, without waiting", async () => {
    const order: string[] = [];
    edit(vi.fn(async () => order.push("edit")));
    action(vi.fn(async () => order.push("publish")));
    await tick();
    expect(order).toEqual(["edit", "publish"]);
  });

  it("keeps one request in flight and sends a newer value after it", async () => {
    let finish = () => {};
    const slow = vi.fn(() => new Promise<void>((r) => (finish = r)));
    const newer = ok();
    edit(slow);
    await tick(800);
    edit(newer);
    await tick(5000);
    expect(newer).not.toHaveBeenCalled();
    finish();
    await tick();
    expect(newer).toHaveBeenCalledTimes(1);
  });
});

describe("when a request fails", () => {
  it("keeps the change through a network drop and retries", async () => {
    const run = vi.fn().mockRejectedValueOnce(new TypeError("Failed to fetch")).mockResolvedValue({});
    action(run);
    await tick();
    expect(saveQueue.status("r1")).toBe("error");
    expect(saveQueue.problems().waiting).toBe(true);
    expect(saveQueue.hasUnsaved()).toBe(true);
    await tick(2000);
    expect(run).toHaveBeenCalledTimes(2);
    expect(saveQueue.status("r1")).toBe("saved");
    expect(saveQueue.problems().waiting).toBe(false);
  });

  it("waits as long as Retry-After says on 429", async () => {
    const limited = new ApiError("Too Many Attempts.", 429, undefined, 40);
    const run = vi.fn().mockRejectedValueOnce(limited).mockResolvedValue({});
    action(run);
    await tick(39_000);
    expect(run).toHaveBeenCalledTimes(1);
    await tick(1000);
    expect(run).toHaveBeenCalledTimes(2);
  });

  it("sets a rejected change aside, reports it, and carries on", async () => {
    const rejected = vi.fn().mockRejectedValue(new ApiError("Not found", 404));
    const next = ok();
    action(rejected);
    action(next);
    await tick();
    expect(next).toHaveBeenCalled();
    expect(saveQueue.status("r1")).toBe("error");
    expect(saveQueue.problems().failed).toEqual([{ label: "Aksi", message: "Not found" }]);
    expect(saveQueue.hasFailed("r1")).toBe(true);
  });

  it("forgets a failure once a newer value for the same field is saved", async () => {
    edit(vi.fn().mockRejectedValue(new ApiError("Invalid", 422)));
    await tick(800);
    edit(ok());
    await tick(800);
    expect(saveQueue.problems().failed).toEqual([]);
    expect(saveQueue.status("r1")).toBe("saved");
  });

  it("retries failed changes in their original order when asked", async () => {
    const order: string[] = [];
    const flaky = (name: string) =>
      vi.fn().mockRejectedValueOnce(new ApiError("no", 422)).mockImplementation(async () => order.push(name));
    action(flaky("first"));
    action(flaky("second"));
    await tick();
    saveQueue.retryFailed();
    await tick();
    expect(order).toEqual(["first", "second"]);
  });

  it("stops retrying a server error so other changes are not blocked for ever", async () => {
    const broken = vi.fn().mockRejectedValue(new ApiError("boom", 500));
    const next = ok();
    action(broken);
    action(next);
    await tick(120_000);
    expect(broken).toHaveBeenCalledTimes(5);
    expect(next).toHaveBeenCalled();
    expect(saveQueue.hasFailed("r1")).toBe(true);
  });

  it("aborts a request that never answers and retries it", async () => {
    let calls = 0;
    const hangs = vi.fn(
      ({ signal }: { signal?: AbortSignal }) =>
        new Promise<void>((resolve, reject) => {
          if (++calls > 1) return resolve();
          signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
        })
    );
    action(hangs);
    await tick(32_000);
    expect(hangs).toHaveBeenCalledTimes(2);
    expect(saveQueue.status("r1")).toBe("saved");
  });
});

describe("deleting", () => {
  it("drops unsent and failed changes of the deleted record", async () => {
    action(vi.fn().mockRejectedValue(new ApiError("no", 422)), { entities: ["r1", "e1"] });
    await tick();
    const unsent = ok();
    edit(unsent);
    const remove = ok();
    action(remove, { entities: ["r1", "e1"], removes: "e1" });
    await tick(1000);
    expect(unsent).not.toHaveBeenCalled();
    expect(remove).toHaveBeenCalled();
    expect(saveQueue.problems().failed).toEqual([]);
  });

  it("sends nothing for a record the server never accepted", async () => {
    action(vi.fn().mockRejectedValue(new ApiError("no", 422)), { entities: ["r1", "e1"], creates: "e1" });
    await tick();
    const remove = ok();
    action(remove, { entities: ["r1", "e1"], removes: "e1" });
    await tick();
    expect(remove).not.toHaveBeenCalled();
    expect(saveQueue.hasUnsaved()).toBe(false);
  });

  it("counts 404 as done only when an earlier attempt may have got through", async () => {
    const lostReply = vi
      .fn()
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockRejectedValue(new ApiError("Not found", 404));
    action(lostReply, { removes: "a" });
    await tick(2000);
    expect(saveQueue.problems().failed).toEqual([]);

    action(vi.fn().mockRejectedValue(new ApiError("Not found", 404)), { removes: "b" });
    await tick();
    expect(saveQueue.problems().failed).toHaveLength(1);
  });
});

describe("login and leaving the page", () => {
  it("never sends a change under a different login", async () => {
    localStorage.setItem("matrix_auth_token", "first-user");
    const run = ok();
    edit(run);
    localStorage.setItem("matrix_auth_token", "second-user");
    await tick(800);
    expect(run).not.toHaveBeenCalled();
    expect(saveQueue.hasUnsaved()).toBe(false);
  });

  it("sends waiting edits with keepalive when the page is closed", async () => {
    const run = ok();
    edit(run);
    saveQueue.sendOnLeave();
    expect(run).toHaveBeenCalledWith({ keepalive: true });
  });
});

describe("found in review", () => {
  it("hands over an edit that is already being sent when the page closes", async () => {
    const run = vi.fn(() => new Promise<void>(() => {}));
    edit(run);
    saveQueue.flush();
    saveQueue.sendOnLeave();
    expect(run).toHaveBeenLastCalledWith({ keepalive: true });
  });

  it("does not retry an old publish after the report was edited again", async () => {
    const publish = vi.fn().mockRejectedValue(new ApiError("held back", 409));
    action(publish, { key: "publish:r1", outdatedByEdits: true });
    await tick();
    edit(ok());
    saveQueue.retryFailed();
    await tick(1000);
    expect(publish).toHaveBeenCalledTimes(1);
  });

  it("gives up on a request that keeps timing out", async () => {
    const slow = vi.fn(
      ({ signal }: { signal?: AbortSignal }) =>
        new Promise<void>((_, reject) =>
          signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")))
        )
    );
    action(slow);
    await tick(600_000);
    expect(slow).toHaveBeenCalledTimes(5);
    expect(saveQueue.hasFailed("r1")).toBe(true);
  });
});

describe("one-off saves outside the report queue", () => {
  it("lists a failure until the data has been reloaded", () => {
    saveQueue.report("Item", new TypeError("Failed to fetch"));
    expect(saveQueue.problems().reported).toHaveLength(1);
    const mark = saveQueue.mark();
    saveQueue.report("JO", new ApiError("no", 500));
    saveQueue.clearReported(mark);
    expect(saveQueue.problems().reported).toEqual([{ label: "JO", message: "no" }]);
  });
});
