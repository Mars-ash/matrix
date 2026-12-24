import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useAuth } from "@/lib/auth";
import { StaffOnly } from "./staff-only";

const replace = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace, prefetch: vi.fn() }),
}));

vi.mock("@/lib/auth", () => ({ useAuth: vi.fn() }));

function as(role: "controller" | "viewer" | "customer") {
  vi.mocked(useAuth).mockReturnValue({
    user: { id: 1, name: "X", email: null, role },
    token: "t",
    role,
    isController: role === "controller",
    isViewer: role === "viewer" || role === "customer",
    isCustomer: role === "customer",
    isLoading: false,
    login: vi.fn(),
    logout: vi.fn(),
  });
}

describe("StaffOnly", () => {
  beforeEach(() => replace.mockReset());

  it("sends a customer to the dashboard without mounting the page", () => {
    as("customer");
    const Page = vi.fn(() => <p>PO Tracker</p>);
    render(
      <StaffOnly>
        <Page />
      </StaffOnly>
    );
    expect(replace).toHaveBeenCalledWith("/");
    expect(Page).not.toHaveBeenCalled();
    expect(screen.queryByText("PO Tracker")).not.toBeInTheDocument();
  });

  it.each(["controller", "viewer"] as const)("shows the page to a %s", (role) => {
    as(role);
    render(
      <StaffOnly>
        <p>PO Tracker</p>
      </StaffOnly>
    );
    expect(screen.getByText("PO Tracker")).toBeInTheDocument();
    expect(replace).not.toHaveBeenCalled();
  });
});
