import { render, screen, fireEvent } from "@testing-library/react";
import { describe, expect, it, vi, beforeEach } from "vitest";
import DashboardPage from "./page";
import { useAppState, useAppDispatch, type AppState } from "@/lib/store";
import { AuthProvider } from "@/lib/auth";

vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
}));

vi.mock("@/lib/store", () => ({
  useAppState: vi.fn(),
  useAppDispatch: vi.fn(),
}));

const mockDashboardState: AppState = {
  isHydrated: true,
  projects: [
    {
      id: "proj-1",
      name: "Alpha Tooling",
      customer: "PT Honda",
      company: "BKP",
      jos: [
        {
          id: "jo-1",
          joNumber: "126.110",
          product: "Front Bracket",
          type: "PROGRESSIVE",
          targetDate: "2026-12-01",
          categories: [],
          activities: [],
        },
      ],
    },
    {
      id: "proj-2",
      name: "Beta Mold",
      customer: "PT Toyota",
      company: "BMI",
      jos: [
        {
          id: "jo-2",
          joNumber: "126.220",
          product: "Rear Cover",
          type: "TANDEM",
          targetDate: "2026-12-15",
          categories: [],
          activities: [],
        },
      ],
    },
  ],
};

function renderDashboard() {
  return render(
    <AuthProvider>
      <DashboardPage />
    </AuthProvider>
  );
}

describe("DashboardPage", () => {
  const mockDispatch = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useAppDispatch).mockReturnValue(mockDispatch);
  });

  it("defaults all projects to collapsed with the Buka Semua button", () => {
    vi.mocked(useAppState).mockReturnValue(mockDashboardState);

    renderDashboard();

    const toggleAllBtn = screen.getByRole("button", { name: "Buka Semua" });
    expect(toggleAllBtn).toBeInTheDocument();
    expect(toggleAllBtn).toHaveAttribute("title", "Buka semua daftar JO");

    expect(screen.getByRole("button", { name: /Buka daftar JO Alpha Tooling/i })).toHaveAttribute(
      "aria-expanded",
      "false"
    );
    expect(screen.getByRole("button", { name: /Buka daftar JO Beta Mold/i })).toHaveAttribute(
      "aria-expanded",
      "false"
    );

    expect(screen.queryByText("126.110")).not.toBeInTheDocument();
    expect(screen.queryByText("126.220")).not.toBeInTheDocument();
  });

  it("keeps projects collapsed when data hydrates asynchronously", () => {
    vi.mocked(useAppState).mockReturnValue({ projects: [], isHydrated: true });

    const { rerender } = renderDashboard();
    expect(screen.queryByRole("button", { name: /Buka Semua|Tutup Semua/i })).not.toBeInTheDocument();

    vi.mocked(useAppState).mockReturnValue(mockDashboardState);
    rerender(
      <AuthProvider>
        <DashboardPage />
      </AuthProvider>
    );

    expect(screen.getByRole("button", { name: "Buka Semua" })).toBeInTheDocument();
    expect(screen.queryByText("126.110")).not.toBeInTheDocument();
    expect(screen.queryByText("126.220")).not.toBeInTheDocument();
  });

  it("expands all projects when clicking Buka Semua and collapses them when clicking Tutup Semua", () => {
    vi.mocked(useAppState).mockReturnValue(mockDashboardState);

    renderDashboard();

    fireEvent.click(screen.getByRole("button", { name: "Buka Semua" }));

    expect(screen.getByRole("button", { name: "Tutup Semua" })).toBeInTheDocument();
    expect(screen.getByText("126.110")).toBeInTheDocument();
    expect(screen.getByText("126.220")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Tutup daftar JO Alpha Tooling/i })).toHaveAttribute(
      "aria-expanded",
      "true"
    );

    fireEvent.click(screen.getByRole("button", { name: "Tutup Semua" }));

    expect(screen.getByRole("button", { name: "Buka Semua" })).toBeInTheDocument();
    expect(screen.queryByText("126.110")).not.toBeInTheDocument();
    expect(screen.queryByText("126.220")).not.toBeInTheDocument();
  });

  it("toggles an individual project section and collapses it with Tutup Semua", () => {
    vi.mocked(useAppState).mockReturnValue(mockDashboardState);

    renderDashboard();

    fireEvent.click(screen.getByRole("button", { name: /Buka daftar JO Alpha Tooling/i }));

    expect(screen.getByText("126.110")).toBeInTheDocument();
    expect(screen.queryByText("126.220")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Tutup Semua" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Tutup Semua" }));

    expect(screen.queryByText("126.110")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Buka Semua" })).toBeInTheDocument();
  });

  it("auto-expands matching projects while searching and returns to collapsed state when cleared", () => {
    vi.mocked(useAppState).mockReturnValue(mockDashboardState);

    renderDashboard();

    const searchInput = screen.getByPlaceholderText("Cari project, JO, atau part...");
    fireEvent.change(searchInput, { target: { value: "126.110" } });

    expect(screen.getByText("126.110")).toBeInTheDocument();
    expect(screen.queryByText("126.220")).not.toBeInTheDocument();

    fireEvent.change(searchInput, { target: { value: "" } });

    expect(screen.queryByText("126.110")).not.toBeInTheDocument();
  });
});
