import { render, screen, fireEvent } from "@testing-library/react";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { AuthProvider } from "@/lib/auth";
import { useAppState, type AppState } from "@/lib/store";
import { ProjectsReloadContext } from "@/lib/projects-reload";
import { MOCK_PROJECT } from "@/lib/mock-data";
import { AppShell } from "./app-shell";

vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
}));

vi.mock("@/lib/store", () => ({
  useAppState: vi.fn(),
  useAppDispatch: vi.fn(),
}));

function renderShell(state: AppState, reload = vi.fn(), isReloading = false) {
  vi.mocked(useAppState).mockReturnValue(state);
  render(
    <AuthProvider>
      <ProjectsReloadContext.Provider value={{ reload, isReloading }}>
        <AppShell>
          <div>Content</div>
        </AppShell>
      </ProjectsReloadContext.Provider>
    </AuthProvider>
  );
  return reload;
}

describe("AppShell load error banner", () => {
  beforeEach(() => {
    vi.mocked(useAppState).mockReset();
  });

  it("stays hidden when projects loaded fine", () => {
    renderShell({ projects: [], isHydrated: true, loadError: null });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("explains the failure and retries when nothing is cached", () => {
    const reload = renderShell({ projects: [], isHydrated: true, loadError: "Failed to fetch" });

    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("Gagal memuat data dari server.");
    expect(alert).toHaveTextContent("Cek koneksi jaringan");

    fireEvent.click(screen.getByRole("button", { name: "Coba lagi" }));
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("warns that cached data may be stale", () => {
    renderShell({ projects: [structuredClone(MOCK_PROJECT)], isHydrated: true, loadError: "503" });
    expect(screen.getByRole("alert")).toHaveTextContent("data terakhir yang tersimpan di perangkat ini");
  });

  it("disables the retry button while reloading", () => {
    renderShell({ projects: [], isHydrated: true, loadError: "503" }, vi.fn(), true);
    expect(screen.getByRole("button", { name: "Memuat..." })).toBeDisabled();
  });
});
