import { describe, expect, it, vi } from "vitest";
import { apply, compare } from "./recover-drafts.mjs";

const entry = (id: string, text: string, extra: object = {}) => ({ id, order: 1, text, photos: [], ...extra });
const finding = (p: string, problems: object[], extra: object = {}) => ({
  id: p, order: 1, problems, causes: [], correctiveActions: [], ...extra,
});
const report = (id: string, name: string, findings: object[], extra: object = {}) => ({
  id, name, findings, customer: "PT A", jobNo: "JO-1", picName: "", approvedByName: "",
  updatedAt: "2026-12-01", ...extra,
});
const server = (...trialSessions: object[]) => [{ jos: [{ id: "j1", joNumber: "JO-1", trialSessions }] }];
const draft = (...sessions: object[]) => ({ rows: [{ key: "j1", sessions }], local: null });

// The browser's IDs differ from the server's, as after "add finding" (N1).
const onServer = () => report("s1", "T0", [finding("sf", [entry("sp", "Burr on")])]);
const inBrowser = () => report("s1", "T0", [finding("bf", [entry("bp", "Burr on the edge")])]);

describe("compare", () => {
  it("matches by position, names the server record and leaves it unconfirmed", () => {
    expect(compare(server(onServer()), draft(inBrowser()))).toEqual([
      expect.objectContaining({
        kind: "field", apply: false, entryId: "sp", field: "text",
        server: "Burr on", browser: "Burr on the edge", note: "server text is cut off",
      }),
    ]);
  });

  it("never proposes blanking what the server has", () => {
    const blank = report("s1", "T0", [finding("bf", [entry("bp", "")])], { customer: "" });
    expect(compare(server(onServer()), draft(blank))).toEqual([]);
  });

  it("lists text that has no record on the server, and ignores empty rows", () => {
    const more = report("s1", "T0", [
      finding("bf", [entry("bp", "Burr on"), entry("bp2", "Second", { order: 2 }), entry("bp3", "", { order: 3 })]),
      finding("bf2", [entry("bp4", "Crack")], { order: 2 }),
    ]);
    const items = compare(server(onServer()), draft(more));
    expect(items.map((i) => i.kind)).toEqual(["entry", "finding"]);
  });

  it("only lists a report it cannot match safely", () => {
    const items = compare(
      server(report("a", "T1", []), report("b", "T1", [])),
      draft(report("local-1", "T1", []), report("local-2", "Gone", []))
    );
    expect(items.map((i) => i.kind)).toEqual(["ambiguous-report", "report-not-on-server"]);
  });
});

describe("apply", () => {
  const api = () => {
    const request = vi.fn(async (method: string) => (method === "GET" ? { data: server(onServer()) } : {}));
    const writes = () => request.mock.calls.filter(([method]) => method !== "GET");
    return { request, writes };
  };

  it("sends only confirmed differences", async () => {
    const items = compare(server(onServer()), draft(inBrowser()));
    const { request, writes } = api();
    await apply(items, draft(inBrowser()), request);
    expect(writes()).toEqual([]);

    items[0].apply = true;
    await apply(items, draft(inBrowser()), request);
    expect(writes()).toEqual([["PATCH", "/trial-entries/sp", { text: "Burr on the edge" }]]);
  });

  it("leaves a field alone if the server changed after the comparison", async () => {
    const items = compare(server(onServer()), draft(inBrowser()));
    items[0].apply = true;
    items[0].server = "something older";
    const { request, writes } = api();
    const result = await apply(items, draft(inBrowser()), request);
    expect(writes()).toEqual([]);
    expect(result[0]).toMatch(/changed on the server/);
  });
});
