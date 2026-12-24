import { afterEach, describe, expect, it, vi } from "vitest";
import { AUTH_USER_KEY } from "./auth-storage";
import { loadTrialSessionsFromStorage, TRIAL_STORAGE_KEY } from "./trial-storage";

describe("local trial storage and customer accounts", () => {
  afterEach(() => localStorage.clear());

  const staffDraft = { "jo-1": [{ id: "s1", name: "Trial 2 (draft)" }] };

  it("keeps staff drafts available to staff", () => {
    localStorage.setItem(AUTH_USER_KEY, JSON.stringify({ id: 1, role: "controller" }));
    localStorage.setItem(TRIAL_STORAGE_KEY, JSON.stringify(staffDraft));
    expect(loadTrialSessionsFromStorage()["jo-1"]).toHaveLength(1);
  });

  it("never hands drafts left on the device to a customer account", () => {
    localStorage.setItem(AUTH_USER_KEY, JSON.stringify({ id: 9, role: "customer" }));
    localStorage.setItem(TRIAL_STORAGE_KEY, JSON.stringify(staffDraft));
    expect(loadTrialSessionsFromStorage()).toEqual({});
  });
});

describe("switching accounts at login", () => {
  afterEach(() => localStorage.clear());

  it("drops the cached projects and blocks writes until the page reloads", async () => {
    vi.resetModules();
    const { beginSessionSwitch, isSessionSwitching } = await import("./auth-storage");
    const { saveTrialSessionsToStorage, TRIAL_STORAGE_KEY: KEY } = await import("./trial-storage");
    localStorage.setItem("matrix_projects_cache", "[{}]");

    beginSessionSwitch();

    expect(isSessionSwitching()).toBe(true);
    expect(localStorage.getItem("matrix_projects_cache")).toBeNull();
    saveTrialSessionsToStorage([
      { id: "p", name: "P", customer: "C", jos: [{ id: "jo-1", joNumber: "1", trialSessions: [{ id: "s" }] }] },
    ] as never);
    await new Promise((r) => setTimeout(r, 0));
    expect(localStorage.getItem(KEY)).toBeNull();
  });
});
