import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ProcessControlCell } from "./process-control-cell";

vi.mock("@/lib/auth", () => ({
  useAuth: () => ({ user: { id: 9, name: "Budi", role: "customer" }, isController: false, isViewer: true, isCustomer: true }),
}));

vi.mock("@/lib/store", () => ({ useAppDispatch: () => vi.fn() }));

describe("ProcessControlCell for a customer", () => {
  it("shows the Problem status but no problem-note button", () => {
    render(
      <ProcessControlCell
        control={{ id: "c1", process: "Machining", status: "Problem", notes: "", photos: [] }}
        projectId="p1"
        joId="jo1"
        categoryId="cat1"
        itemId="i1"
        itemDescription="Plate Top"
        onStatusChange={vi.fn()}
      />
    );

    expect(screen.getByText("Problem")).toBeInTheDocument();
    expect(screen.queryByLabelText(/Catatan problem/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
  });
});
