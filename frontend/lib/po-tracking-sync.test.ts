import { describe, expect, it, vi } from "vitest";
import { reducer, initialState } from "./store";
import { syncActionToBackend } from "./store-sync";
import { api } from "./api-client";
import type { AppAction } from "./store-types";

vi.mock("./api-client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./api-client")>();
  return {
    ...actual,
    api: {
      ...actual.api,
      updatePoTracking: vi.fn(() => Promise.resolve({})),
      updateControlStatus: vi.fn(() => Promise.resolve({})),
      updateControlTargetDate: vi.fn(() => Promise.resolve({})),
    },
  };
});

function poAction(targetArrival: string, status?: "Done"): AppAction {
  const project = initialState.projects[0];
  const jo = project.jos[0];
  const category = jo.categories[0];
  return {
    type: "UPDATE_PO_TRACKING",
    projectId: project.id,
    joId: jo.id,
    categoryId: category.id,
    itemId: category.items[0].id,
    process: "Material",
    status,
    tracking: { supplier: "PT Baja", poNo: "", poDate: "", targetArrival, notes: "" },
  } as AppAction;
}

const itemOf = (state: typeof initialState) => state.projects[0].jos[0].categories[0].items[0];

describe("PO tracking sync", () => {
  it("sends one request and leaves the Arrival control to the server", () => {
    const state = structuredClone(initialState);
    for (const control of itemOf(state).controls) control.id = `ctrl-${control.process}`;

    syncActionToBackend(poAction("2027-01-10", "Done"), vi.fn(), () => state);

    expect(api.updatePoTracking).toHaveBeenCalledTimes(1);
    expect(api.updateControlStatus).not.toHaveBeenCalled();
    expect(api.updateControlTargetDate).not.toHaveBeenCalled();
  });

  it("clears every copy of the arrival date when an edit empties it", () => {
    const dated = reducer(structuredClone(initialState), poAction("2027-01-10"));
    const next = itemOf(reducer(dated, poAction("")));

    expect(next.controls.find((c) => c.process === "Arrival")?.targetDate).toBeUndefined();
    expect(next.arrivalTargetDate).toBeUndefined();
    expect(next.controls.find((c) => c.process === "Material")?.poTracking?.targetArrival).toBe("");
  });
});
