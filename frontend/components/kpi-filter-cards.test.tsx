import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { KpiFilterCards, KpiFilterNotice, type DeadlineFilter, type KpiFilterCard } from "./kpi-filter-cards";

const cards: KpiFilterCard[] = [
  { filter: "all", label: "PO Aktif", shortLabel: "Aktif", value: 18, hint: "PO belum selesai" },
  { filter: "urgent", label: "Mendekati Arrival", shortLabel: "Mendekati", value: 0, hint: "H-3 sampai Hari H" },
  { filter: "overdue", label: "Overdue", shortLabel: "Overdue", value: 2, hint: "Melewati target" },
];

function renderCards(active: DeadlineFilter, onChange = vi.fn()) {
  render(<KpiFilterCards cards={cards} active={active} onChange={onChange} />);
  return onChange;
}

describe("KpiFilterCards", () => {
  it("filters to a deadline bucket when its card is tapped", () => {
    const onChange = renderCards("all");
    fireEvent.click(screen.getByRole("button", { name: "Overdue: 2" }));
    expect(onChange).toHaveBeenCalledWith("overdue");
  });

  it("marks the active card as pressed and clears the filter when it is tapped again", () => {
    const onChange = renderCards("overdue");
    const overdue = screen.getByRole("button", { name: "Overdue: 2" });
    expect(overdue).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "PO Aktif: 18" })).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(overdue);
    expect(onChange).toHaveBeenCalledWith("all");
  });

  it("goes back to everything from the 'all' card", () => {
    const onChange = renderCards("overdue");
    fireEvent.click(screen.getByRole("button", { name: "PO Aktif: 18" }));
    expect(onChange).toHaveBeenCalledWith("all");
  });

  it("disables a card with nothing to show", () => {
    renderCards("all");
    expect(screen.getByRole("button", { name: "Mendekati Arrival: 0" })).toBeDisabled();
  });

  it("keeps an active card usable after its count drops to zero, so the filter can be cleared", () => {
    renderCards("urgent");
    expect(screen.getByRole("button", { name: "Mendekati Arrival: 0" })).toBeEnabled();
  });
});

describe("KpiFilterNotice", () => {
  it("names the filter and clears it", () => {
    const onClear = vi.fn();
    render(<KpiFilterNotice label="Overdue" shown={2} onClear={onClear} />);
    expect(screen.getByRole("status")).toHaveTextContent("Filter: Overdue · 2 item");
    fireEvent.click(screen.getByRole("button", { name: /hapus filter/i }));
    expect(onClear).toHaveBeenCalled();
  });
});
