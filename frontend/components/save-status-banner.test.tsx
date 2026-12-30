import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SaveStatusBanner } from "./save-status-banner";
import { saveQueue } from "@/lib/save-queue";
import { ProjectsReloadContext } from "@/lib/projects-reload";
import { ApiError } from "@/lib/api-client";

const reload = vi.fn();
const show = () =>
  render(
    <ProjectsReloadContext.Provider value={{ reload, isReloading: false }}>
      <SaveStatusBanner />
    </ProjectsReloadContext.Provider>
  );
const flushPromises = () => act(async () => {});
const reject = () => vi.fn().mockRejectedValue(new ApiError("Ditolak", 422));

beforeEach(() => {
  saveQueue.reset();
  reload.mockClear();
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe("SaveStatusBanner", () => {
  it("shows nothing while everything is saved", () => {
    const { container } = show();
    expect(container).toBeEmptyDOMElement();
  });

  it("lists a refused report change and retries it", async () => {
    show();
    const run = vi.fn().mockRejectedValueOnce(new ApiError("Ditolak", 422)).mockResolvedValue({});
    act(() => saveQueue.save({ label: "Isian laporan", entities: ["r1"], run }));
    await flushPromises();
    expect(screen.getByRole("alert")).toHaveTextContent("Isian laporan — Ditolak");
    fireEvent.click(screen.getByRole("button", { name: "Coba lagi" }));
    await flushPromises();
    expect(run).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("offers to reload server data after another save failed", () => {
    show();
    act(() => saveQueue.report("Ubah item", new TypeError("Failed to fetch")));
    fireEvent.click(screen.getByRole("button", { name: "Muat ulang data" }));
    expect(reload).toHaveBeenCalled();
  });

  it("warns before closing only while something is unsaved", async () => {
    show();
    const leave = () => {
      const event = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    };
    expect(leave()).toBe(false);
    act(() => saveQueue.save({ label: "x", entities: ["r1"], run: reject() }));
    await flushPromises();
    expect(leave()).toBe(true);
  });

  it("saves when the tab is hidden and hands edits over when the page closes", () => {
    show();
    const flush = vi.spyOn(saveQueue, "flush").mockImplementation(() => {});
    const onLeave = vi.spyOn(saveQueue, "sendOnLeave").mockImplementation(() => {});
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    document.dispatchEvent(new Event("visibilitychange"));
    window.dispatchEvent(new Event("pagehide"));
    expect(flush).toHaveBeenCalled();
    expect(onLeave).toHaveBeenCalled();
  });
});
