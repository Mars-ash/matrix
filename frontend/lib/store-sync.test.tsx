import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { StoreProvider, clearTrialStorageCache, useAppDispatch, useAppState } from "./store";
import { saveQueue } from "./save-queue";
import { API_BASE_URL } from "./config";
import type { Project, TrialSession } from "./types";

vi.mock("./auth", () => ({ useAuth: () => ({ token: null, isLoading: false }) }));

type Call = { method: string; path: string; body: any };
let calls: Call[] = [];
let answer: (call: Call) => { status?: number; data?: unknown } | "offline";

const fetchMock = vi.fn(async (url: string, init: RequestInit = {}) => {
  const body = init.body instanceof FormData ? Object.fromEntries(init.body) : init.body && JSON.parse(String(init.body));
  const call = { method: init.method ?? "GET", path: url.replace(API_BASE_URL, ""), body };
  calls.push(call);
  const reply = answer(call);
  if (reply === "offline") throw new TypeError("Failed to fetch");
  const status = reply.status ?? 200;
  return { ok: status < 400, status, headers: { get: () => null }, json: async () => ({ data: reply.data, message: "x" }) };
});

const sent = (method: string, part = "") => calls.filter((c) => c.method === method && c.path.includes(part));
const tick = (ms = 0) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
const now = "2026-12-01T00:00:00.000Z";

const finding = (n: string) => ({
  id: `f${n}`,
  order: 1,
  createdAt: now,
  updatedAt: now,
  problems: [{ id: `p${n}`, text: "", photos: [], order: 1, createdAt: now, updatedAt: now }],
  causes: [{ id: `c${n}`, text: "", photos: [], order: 1, createdAt: now, updatedAt: now }],
  correctiveActions: [{ id: `a${n}`, text: "", targetDate: "", pic: "", status: "On Process" as const, photos: [], order: 1, createdAt: now, updatedAt: now }],
});

const report = (id: string, extra: Partial<TrialSession> = {}): TrialSession => ({
  id, joId: "j1", name: `Report ${id}`, trialDate: "2026-12-01", updateDate: "2026-12-01",
  customer: "PT A", jobNo: "JO-1", picName: "Pic", approvedByName: "Lead",
  findings: [], createdAt: now, updatedAt: now, ...extra,
});

function setup() {
  const view = renderHook(() => ({ state: useAppState(), dispatch: useAppDispatch() }), { wrapper: StoreProvider });
  const jo = { id: "j1", joNumber: "JO-1", categories: [], trialSessions: [report("r1", { findings: [finding("1")] })] };
  act(() =>
    view.result.current.dispatch({
      type: "SET_PROJECTS",
      projects: [{ id: "pr1", name: "Proj", jos: [jo] } as unknown as Project],
    })
  );
  const ids = { projectId: "pr1", joId: "j1" };
  return {
    sessions: () => view.result.current.state.projects[0].jos[0].trialSessions!,
    send: (action: Record<string, unknown>) => act(() => view.result.current.dispatch({ ...ids, ...action } as any)),
    type: (entryId: string, text: string, findingId = "f1") =>
      act(() =>
        view.result.current.dispatch({
          ...ids, type: "UPDATE_TRIAL_ENTRY", sessionId: "r1", findingId, section: "problems", entryId, updates: { text },
        })
      ),
  };
}

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  clearTrialStorageCache();
  saveQueue.reset();
  calls = [];
  answer = () => ({});
  vi.stubGlobal("fetch", fetchMock);
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("typing (#1)", () => {
  it("sends one save holding the full text", async () => {
    const app = setup();
    for (let i = 1; i <= 200; i++) app.type("p1", "a".repeat(i));
    await tick(800);
    expect(sent("PATCH")).toHaveLength(1);
    expect(sent("PATCH")[0].body).toEqual({ text: "a".repeat(200) });
  });

  it("keeps the text through a network drop", async () => {
    const app = setup();
    answer = () => "offline";
    app.type("p1", "burr on edge");
    await tick(800);
    expect(saveQueue.status("r1")).toBe("error");
    answer = () => ({});
    await tick(30_000);
    expect(sent("PATCH").at(-1)!.body).toEqual({ text: "burr on edge" });
    expect(saveQueue.status("r1")).toBe("saved");
  });
});

describe("matching IDs (N1)", () => {
  it("creates a finding with the browser's entry IDs before saving text into it", async () => {
    const app = setup();
    app.send({ type: "ADD_TRIAL_FINDING", sessionId: "r1", finding: finding("2") });
    app.type("p2", "new text", "f2");
    await tick(800);
    expect(calls.map((c) => `${c.method} ${c.path}`)).toEqual([
      "POST /trial-sessions/r1/findings",
      "PATCH /trial-entries/p2",
    ]);
    expect(calls[0].body).toEqual({ id: "f2", entryIds: { problems: "p2", causes: "c2", correctiveActions: "a2" } });
  });

  it("gives a new report the server's starting finding and keeps what was added meanwhile", async () => {
    const app = setup();
    answer = (c) => (c.path === "/jos/j1/trial-sessions" ? { data: report("r2", { findings: [finding("s")] }) } : {});
    app.send({ type: "CREATE_TRIAL_SESSION", session: report("r2") });
    app.send({ type: "ADD_TRIAL_FINDING", sessionId: "r2", finding: finding("mine") });
    await tick();
    const created = app.sessions().find((s) => s.id === "r2")!;
    expect(created.findings.map((f) => [f.id, f.order])).toEqual([["fs", 1], ["fmine", 2]]);
  });

  it("shows a duplicate only once the server has made it", async () => {
    const app = setup();
    let online = false;
    const serverCopy = report("r9", { findings: [finding("copy")] });
    answer = () => (online ? { data: serverCopy } : "offline");
    app.send({ type: "DUPLICATE_TRIAL_SESSION", sourceSessionId: "r1", session: report("r9", { findings: [finding("local")] }) });
    await tick();
    expect(app.sessions().map((s) => s.id)).toEqual(["r1"]);
    online = true;
    await tick(30_000);
    expect(app.sessions().map((s) => s.id)).toEqual(["r1", "r9"]);
    expect(app.sessions()[1].findings[0].id).toBe("fcopy");
    expect(sent("POST", "duplicate").at(-1)!.body).toMatchObject({ id: "r9", trialDate: "2026-12-01" });
  });

  it("does not re-create a report the server does not know", async () => {
    const app = setup();
    answer = () => ({ status: 404 });
    app.send({ type: "UPDATE_TRIAL_SESSION", sessionId: "r1", updates: { picName: "Budi" } });
    app.send({ type: "ADD_TRIAL_FINDING", sessionId: "r1", finding: finding("2") });
    app.send({ type: "PUBLISH_TRIAL_SESSION_TO_VIEWER", sessionId: "r1" });
    await tick(1000);
    expect(sent("POST", "/jos/")).toHaveLength(0);
    expect(saveQueue.status("r1")).toBe("error");
  });

  it("uploads a photo under the browser's photo ID", async () => {
    const app = setup();
    app.send({
      type: "ADD_TRIAL_ENTRY_PHOTO", sessionId: "r1", findingId: "f1", section: "problems", entryId: "p1",
      photo: { id: "ph1", name: "a.jpg", previewUrl: "data:,", addedAt: now },
      file: new File(["x"], "a.jpg", { type: "image/jpeg" }),
    });
    await tick();
    expect(sent("POST", "/trial-entries/p1/photos")[0].body.id).toBe("ph1");
  });
});

describe("publishing", () => {
  it("is sent after pending edits and marked only when the server confirms", async () => {
    const app = setup();
    app.type("p1", "final text");
    app.send({ type: "PUBLISH_TRIAL_SESSION_TO_VIEWER", sessionId: "r1" });
    expect(app.sessions()[0].publishedSnapshot).toBeUndefined();
    await tick();
    expect(calls.map((c) => c.method + " " + c.path)).toEqual([
      "PATCH /trial-entries/p1",
      "POST /trial-sessions/r1/publish",
    ]);
    expect(app.sessions()[0].publishedSnapshot!.findings[0].problems[0].text).toBe("final text");
  });

  it("is held back while a change could not be saved", async () => {
    const app = setup();
    answer = (c) => (c.method === "PATCH" ? { status: 422 } : {});
    app.type("p1", "rejected");
    app.send({ type: "PUBLISH_TRIAL_SESSION_TO_VIEWER", sessionId: "r1" });
    await tick();
    expect(sent("POST", "publish")).toHaveLength(0);
    expect(app.sessions()[0].publishedSnapshot).toBeUndefined();
  });
});

describe("saves outside reports (X1)", () => {
  it("reports a failure instead of staying silent", async () => {
    const app = setup();
    answer = () => "offline";
    app.send({ type: "DELETE_PROJECT" });
    await tick();
    expect(saveQueue.problems().reported).toEqual([
      { label: "Hapus proyek", message: "Tidak ada sambungan ke server" },
    ]);
  });
});

describe("duplicating", () => {
  const duplicate = { type: "DUPLICATE_TRIAL_SESSION", sourceSessionId: "r1", session: report("r9") };

  it("waits while the source report has a change the server refused", async () => {
    const app = setup();
    let refuse = true;
    answer = (c) => (c.method === "PATCH" && refuse ? { status: 422 } : { data: report("r9") });
    app.type("p1", "not on the server yet");
    app.send(duplicate);
    await tick();
    expect(sent("POST", "duplicate")).toHaveLength(0);

    refuse = false;
    act(() => saveQueue.retryFailed());
    await tick();
    expect(calls.map((c) => c.method).slice(-2)).toEqual(["PATCH", "POST"]);
    expect(app.sessions().map((s) => s.id)).toEqual(["r1", "r9"]);
  });

  it("that fails does not block publishing the source report", async () => {
    const app = setup();
    answer = (c) => (c.path.includes("duplicate") ? { status: 422 } : {});
    app.send(duplicate);
    await tick();
    app.send({ type: "PUBLISH_TRIAL_SESSION_TO_VIEWER", sessionId: "r1" });
    await tick();
    expect(sent("POST", "publish")).toHaveLength(1);
    expect(saveQueue.status("r1")).not.toBe("error");
  });
});
