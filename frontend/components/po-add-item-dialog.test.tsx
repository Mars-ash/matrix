import React from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { PoAddItemDialog } from "./po-add-item-dialog";
import { api } from "@/lib/api-client";
import type { Project } from "@/lib/types";

const mockDispatch = vi.fn();
const mockProjects: Project[] = [
  {
    id: "p1",
    name: "Mercedes",
    customer: "PT Astra",
    company: "BKP",
    jos: [
      {
        id: "j1",
        joNumber: "126.110",
        product: "Bracket Die",
        type: "PROGRESSIVE",
        activities: [],
        categories: [
          {
            id: "cat-1",
            label: "PART DIES",
            kind: "Part",
            isCustom: false,
            items: [],
          },
        ],
      },
    ],
  },
];

vi.mock("@/lib/store", () => ({
  useAppDispatch: () => mockDispatch,
  useAppState: () => ({
    projects: mockProjects,
  }),
}));

vi.mock("@/lib/api-client", () => ({
  api: {
    getPartners: vi.fn().mockResolvedValue([]),
    createPoTrackerBatch: vi.fn(),
  },
}));

describe("PoAddItemDialog", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders with 1 row initially, without '(opsional)' or placeholders", () => {
    render(<PoAddItemDialog open={true} onClose={vi.fn()} />);

    expect(screen.getByText("Tambah Item ke PO Tracker")).toBeInTheDocument();
    expect(screen.getByText("Daftar Item (1)")).toBeInTheDocument();

    // Verify no '(opsional)' or '(optional)' label in document
    expect(screen.queryByText(/opsional/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/optional/i)).not.toBeInTheDocument();

    // Verify inputs have no placeholders
    const inputs = screen.getAllByRole("textbox");
    for (const input of inputs) {
      expect(input.getAttribute("placeholder")).toBeNull();
    }
  });

  it("adds and removes rows", async () => {
    const user = userEvent.setup();
    render(<PoAddItemDialog open={true} onClose={vi.fn()} />);

    const addRowBtn = screen.getByRole("button", { name: "Tambah Baris" });
    await user.click(addRowBtn);

    expect(screen.getByText("Daftar Item (2)")).toBeInTheDocument();

    // Remove row
    const deleteBtns = screen.getAllByTitle("Hapus baris");
    expect(deleteBtns).toHaveLength(2);
    await user.click(deleteBtns[1]);

    expect(screen.getByText("Daftar Item (1)")).toBeInTheDocument();
  });

  it("allows submitting even when description is empty", async () => {
    const user = userEvent.setup();
    (api.createPoTrackerBatch as any).mockResolvedValueOnce({
      data: {
        project: mockProjects[0],
        jo: mockProjects[0].jos[0],
        category: mockProjects[0].jos[0].categories[0],
        items: [],
      },
      message: "OK",
    });

    render(<PoAddItemDialog open={true} onClose={vi.fn()} />);

    const submitBtn = screen.getByRole("button", { name: "Tambah Item" });
    await user.click(submitBtn);

    expect(api.createPoTrackerBatch).toHaveBeenCalledWith(
      expect.objectContaining({
        items: [
          expect.objectContaining({
            description: "-",
          }),
        ],
      })
    );
  });

  it("submits single or multiple items with No. PO per row and dimension optional", async () => {
    const user = userEvent.setup();
    (api.createPoTrackerBatch as any).mockResolvedValueOnce({
      data: {
        project: mockProjects[0],
        jo: mockProjects[0].jos[0],
        category: mockProjects[0].jos[0].categories[0],
        items: [
          {
            id: "i1",
            no: "1",
            description: "Punch Plate",
            dimension: "",
            material: "SKS3",
            qty: 1,
            controls: [],
          },
        ],
      },
      message: "OK",
    });

    render(<PoAddItemDialog open={true} onClose={vi.fn()} />);

    const textboxes = screen.getAllByRole("textbox");
    // Textboxes in row 1: no (0), poNo (1), description (2), dimension (3)
    await user.type(textboxes[1], "PO/2026/01");
    await user.type(textboxes[2], "Punch Plate");

    const submitBtn = screen.getByRole("button", { name: "Tambah Item" });
    await user.click(submitBtn);

    expect(api.createPoTrackerBatch).toHaveBeenCalledWith(
      expect.objectContaining({
        items: [
          expect.objectContaining({
            poNo: "PO/2026/01",
            description: "Punch Plate",
            dimension: undefined, // dimension is optional and omitted if empty
          }),
        ],
      })
    );

    await waitFor(() => {
      expect(mockDispatch).toHaveBeenCalledWith(
        expect.objectContaining({
          type: "INSERT_TRACKER_ITEMS",
        })
      );
    });
  });
});
