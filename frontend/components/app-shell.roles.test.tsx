import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useAuth } from "@/lib/auth";
import { AppShell } from "./app-shell";

vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
}));

vi.mock("@/lib/auth", () => ({ useAuth: vi.fn() }));

vi.mock("@/lib/store", () => ({
  useAppState: () => ({ projects: [], isHydrated: true }),
  useAppDispatch: () => vi.fn(),
}));

type Role = "controller" | "viewer" | "customer";

function signInAs(role: Role) {
  vi.mocked(useAuth).mockReturnValue({
    user: { id: 1, name: "Budi", email: null, role, customerName: role === "customer" ? "PT Astra Daihatsu Motor" : null },
    token: "t",
    role,
    isController: role === "controller",
    isViewer: role !== "controller",
    isCustomer: role === "customer",
    isLoading: false,
    login: vi.fn(),
    logout: vi.fn(),
  });
}

function renderShell() {
  render(
    <AppShell>
      <div>Isi halaman</div>
    </AppShell>
  );
}

describe("AppShell by role", () => {
  it("gives controllers the trackers and the customer accounts page", () => {
    signInAs("controller");
    renderShell();
    expect(screen.getByRole("link", { name: "PO Tracker" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Akun Customer" })).toHaveAttribute("href", "/accounts");
    expect(screen.getByRole("button", { name: /^Notifikasi/ })).toBeInTheDocument();
  });

  it("gives viewers the trackers but not account management", () => {
    signInAs("viewer");
    renderShell();
    expect(screen.getByRole("link", { name: "SC Tracker" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Akun Customer" })).not.toBeInTheDocument();
  });

  it("shows customers no internal navigation, only who they are", () => {
    signInAs("customer");
    renderShell();
    expect(screen.queryByRole("link", { name: "PO Tracker" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "SC Tracker" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Akun Customer" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Notifikasi/ })).not.toBeInTheDocument();
    expect(screen.getByText("PT Astra Daihatsu Motor")).toBeInTheDocument();
    expect(screen.getByText("Isi halaman")).toBeInTheDocument();
  });
});
