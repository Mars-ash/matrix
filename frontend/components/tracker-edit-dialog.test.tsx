import { render, screen, fireEvent } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { TrackerEditDialog, type TrackerEditValues } from "./tracker-edit-dialog";

const initial: TrackerEditValues = {
  qty: 2,
  supplier: "",
  poNo: "",
  poDate: "",
  targetArrival: "",
  notes: "",
};

describe("TrackerEditDialog", () => {
  it("saves every PO field in one call", () => {
    const onSave = vi.fn();
    render(
      <TrackerEditDialog
        variant="po"
        context="Lifter · JO 126.110 · PO Mtl"
        initial={initial}
        suppliers={["MISUMI", "PT Baja Makmur"]}
        onClose={vi.fn()}
        onSave={onSave}
      />
    );

    expect(screen.getByText("Lifter · JO 126.110 · PO Mtl")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Supplier"), { target: { value: "MISUMI" } });
    fireEvent.change(screen.getByLabelText("No. PO"), { target: { value: "  PO-MTL-1  " } });
    fireEvent.change(screen.getByLabelText("Tanggal PO"), { target: { value: "2026-12-10" } });
    fireEvent.change(screen.getByLabelText("Target Arrival"), { target: { value: "2026-12-20" } });
    fireEvent.change(screen.getByLabelText("Qty"), { target: { value: "4" } });
    fireEvent.change(screen.getByLabelText("Catatan"), { target: { value: "Kirim sebagian " } });
    fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave).toHaveBeenCalledWith({
      qty: 4,
      supplier: "MISUMI",
      poNo: "PO-MTL-1",
      poDate: "2026-12-10",
      targetArrival: "2026-12-20",
      notes: "Kirim sebagian",
    });
  });

  it("hides PO-only fields for subcont rows and keeps an unknown supplier selectable", () => {
    render(
      <TrackerEditDialog
        variant="subcont"
        context="Die Plate · JO 126.110"
        initial={{ qty: 1, supplier: "OLD VENDOR", targetArrival: "", notes: "" }}
        suppliers={["GEMA"]}
        onClose={vi.fn()}
        onSave={vi.fn()}
      />
    );

    expect(screen.queryByLabelText("No. PO")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Tanggal PO")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Supplier")).toHaveValue("OLD VENDOR");
  });

  it("does not save while the qty field is empty", () => {
    const onSave = vi.fn();
    render(
      <TrackerEditDialog
        variant="subcont"
        context="Die Plate"
        initial={{ qty: 3, supplier: "GEMA", targetArrival: "", notes: "" }}
        suppliers={["GEMA"]}
        onClose={vi.fn()}
        onSave={onSave}
      />
    );

    const qty = screen.getByLabelText("Qty");
    fireEvent.change(qty, { target: { value: "" } });
    expect(qty).toHaveValue(null);
    fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
    expect(onSave).not.toHaveBeenCalled();
  });
});
