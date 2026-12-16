import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useAppDispatch } from "@/lib/store";
import { JoBulkStatusDialog } from "./jo-bulk-dialogs";

vi.mock("@/lib/store", () => ({
  useAppDispatch: vi.fn(),
}));

const dispatch = vi.fn();

function renderDialog() {
  const onClose = vi.fn();
  const onSuccess = vi.fn();
  render(
    <JoBulkStatusDialog open onClose={onClose} projectId="p1" joId="jo1" selectedItemIds={["i1", "i2"]} onSuccess={onSuccess} />
  );
  return { onClose, onSuccess };
}

describe("JoBulkStatusDialog", () => {
  beforeEach(() => {
    dispatch.mockReset();
    vi.mocked(useAppDispatch).mockReturnValue(dispatch);
  });

  it("starts with no process checked, so nothing changes until the user picks one", () => {
    renderDialog();
    for (const box of screen.getAllByRole("checkbox")) expect(box).not.toBeChecked();
    expect(screen.getByRole("button", { name: "Simpan" })).toBeDisabled();
  });

  it("offers '-' and sets only the picked processes to it", () => {
    const { onSuccess } = renderDialog();
    fireEvent.click(screen.getByRole("checkbox", { name: "Grinding" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Wirecut" }));
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "-" } });
    fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

    expect(dispatch).toHaveBeenCalledTimes(1);
    expect(dispatch).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "BULK_UPDATE_STATUS",
        itemIds: ["i1", "i2"],
        processes: ["Grinding", "Wirecut"],
        status: "-",
      })
    );
    expect(onSuccess).toHaveBeenCalled();
  });

  it("does not ask for a target arrival when marking Material as not used", () => {
    renderDialog();
    fireEvent.click(screen.getByRole("checkbox", { name: "Material" }));
    expect(screen.getByText("Target Arrival")).toBeInTheDocument();
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "-" } });
    expect(screen.queryByText("Target Arrival")).not.toBeInTheDocument();
  });
});
