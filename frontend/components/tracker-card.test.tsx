import { render, screen, fireEvent } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { TrackerCard, TrackerEditButton } from "./tracker-card";

describe("TrackerCard", () => {
  it("shows the row's key facts with placeholders for empty fields", () => {
    render(
      <TrackerCard
        id="po-item-1"
        title="Lifter Guide"
        jo={<a href="/jo">126.110</a>}
        meta="No. 22 · PO Mtl · Qty 2"
        fields={[
          { label: "Supplier", value: "PT Sinar Steel" },
          { label: "No. PO", value: "" },
        ]}
        target="14 Des 2026"
        deadline={{ text: "Overdue 1d", color: "red" }}
        notes="Tunggu konfirmasi"
        missing={["No. PO"]}
        status={<span>Problem</span>}
      />
    );

    const card = screen.getByRole("article", { name: "Lifter Guide" });
    expect(card).toHaveAttribute("id", "po-item-1");
    expect(card).toHaveTextContent("PT Sinar Steel");
    expect(card).toHaveTextContent("14 Des 2026");
    expect(card).toHaveTextContent("Overdue 1d");
    expect(card).toHaveTextContent("Catatan: Tunggu konfirmasi");
    expect(card).toHaveTextContent("Belum diisi: No. PO");
  });

  it("only offers selection when a toggle handler is given", () => {
    const onToggle = vi.fn();
    const { rerender } = render(
      <TrackerCard id="a" title="Part A" jo="126.110" fields={[]} status={null} />
    );
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();

    rerender(<TrackerCard id="a" title="Part A" jo="126.110" fields={[]} status={null} onToggleSelect={onToggle} />);
    fireEvent.click(screen.getByRole("checkbox", { name: "Pilih Part A" }));
    expect(onToggle).toHaveBeenCalledTimes(1);
  });
});

describe("TrackerEditButton", () => {
  it("asks to complete rows with missing fields", () => {
    render(<TrackerEditButton itemLabel="Bracket A" missing={["Supplier", "No. PO"]} onClick={vi.fn()} />);
    const button = screen.getByRole("button", { name: "Lengkapi data Bracket A" });
    expect(button).toHaveAttribute("title", "Belum diisi: Supplier, No. PO");
  });

  it("reads Edit for complete rows", () => {
    const onClick = vi.fn();
    render(<TrackerEditButton itemLabel="Bracket A" missing={[]} onClick={onClick} />);
    fireEvent.click(screen.getByRole("button", { name: "Edit data Bracket A" }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});
