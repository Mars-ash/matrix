import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ReorderControls } from "./reorder-controls";

describe("ReorderControls", () => {
  it("names each button after the entry it moves or deletes", () => {
    const onMove = vi.fn();
    const onDelete = vi.fn();
    render(<ReorderControls itemLabel="masalah #2" isFirst={false} isLast={false} onMove={onMove} onDelete={onDelete} />);

    fireEvent.click(screen.getByRole("button", { name: "Pindah masalah #2 ke atas" }));
    fireEvent.click(screen.getByRole("button", { name: "Pindah masalah #2 ke bawah" }));
    fireEvent.click(screen.getByRole("button", { name: "Hapus masalah #2" }));

    expect(onMove.mock.calls).toEqual([["up"], ["down"]]);
    expect(onDelete).toHaveBeenCalledTimes(1);
  });

  it("disables moves past either end", () => {
    render(<ReorderControls itemLabel="temuan 1" isFirst isLast onMove={vi.fn()} onDelete={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Pindah temuan 1 ke atas" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Pindah temuan 1 ke bawah" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Hapus temuan 1" })).toBeEnabled();
  });
});
