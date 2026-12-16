import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { ProcessControlCell } from "./process-control-cell";
import type { Control } from "@/lib/types";

vi.mock("@/lib/auth", () => ({
  useAuth: () => ({
    user: { id: "1", name: "Staff", role: "controller" },
    isController: true,
    isViewer: false,
    logout: vi.fn(),
  }),
}));

vi.mock("@/lib/store", () => ({
  useAppDispatch: () => vi.fn(),
}));

describe("ProcessControlCell Component", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const baseControl: Control = {
    id: "ctrl-1",
    process: "Machining",
    status: "In Progress",
    notes: "",
    photos: [],
  };

  it("does not render problem note indicator when status is In Progress", () => {
    render(
      <ProcessControlCell
        control={baseControl}
        projectId="proj-1"
        joId="jo-1"
        categoryId="cat-1"
        itemId="item-1"
        itemDescription="Plate Top"
        onStatusChange={vi.fn()}
      />
    );

    expect(screen.queryByLabelText(/Catatan problem Plate Top - Machining/i)).not.toBeInTheDocument();
  });

  it("renders problem note indicator when status is Problem and opens dialog on click", () => {
    const problemControl: Control = {
      ...baseControl,
      status: "Problem",
      notes: "Pisau tumpul",
    };

    render(
      <ProcessControlCell
        control={problemControl}
        projectId="proj-1"
        joId="jo-1"
        categoryId="cat-1"
        itemId="item-1"
        itemDescription="Plate Top"
        onStatusChange={vi.fn()}
      />
    );

    const noteButton = screen.getByLabelText(/Catatan problem Plate Top - Machining/i);
    expect(noteButton).toBeInTheDocument();
    expect(noteButton.querySelector("svg")).toBeInTheDocument();

    // Click note button to open dialog
    fireEvent.click(noteButton);

    expect(screen.getByText(/Catatan Problem — Plate Top → Machining/i)).toBeInTheDocument();
    const textarea = screen.getByRole("textbox") as HTMLTextAreaElement;
    expect(textarea.value).toBe("Pisau tumpul");
  });

  const renderCell = (control: Control) =>
    render(
      <ProcessControlCell
        control={control}
        projectId="proj-1"
        joId="jo-1"
        categoryId="cat-1"
        itemId="item-1"
        itemDescription="Plate Top"
        onStatusChange={vi.fn()}
      />
    );

  it("names the status select after its process", () => {
    renderCell(baseControl);
    expect(screen.getByRole("combobox", { name: "Status Machining" })).toHaveValue("In Progress");
  });

  it("draws a not-applicable cell quietly and offers no photo for it", () => {
    renderCell({ ...baseControl, status: "-" });
    expect(screen.getByRole("combobox", { name: "Status Machining" })).toHaveClass("is-na");
    expect(screen.queryByLabelText(/Tambah foto/i)).not.toBeInTheDocument();
  });

  it("marks an empty add-photo button so the table can hide it until the row is hovered", () => {
    renderCell(baseControl);
    expect(screen.getByLabelText("Tambah foto Plate Top - Machining")).toHaveClass("is-empty");
  });

  it("always shows the photo count when photos exist, even on a not-applicable cell", () => {
    const photo = { id: "ph-1", name: "a.jpg", previewUrl: "blob:a", addedAt: "2026-12-01T00:00:00Z" };
    renderCell({ ...baseControl, status: "-", photos: [photo, { ...photo, id: "ph-2" }] });
    const button = screen.getByLabelText("Lihat 2 foto Plate Top - Machining");
    expect(button).not.toHaveClass("is-empty");
    expect(button).toHaveTextContent("2");
  });
});
