import { render, screen, fireEvent } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { RowActionsMenu } from "./row-actions-menu";

function renderMenu() {
  const onEdit = vi.fn();
  const onDelete = vi.fn();
  const onParentClick = vi.fn();
  const onParentKeyDown = vi.fn();
  render(
    <div onClick={onParentClick} onKeyDown={onParentKeyDown}>
      <RowActionsMenu
        label="Aksi project HB24"
        actions={[
          { label: "Edit nama project", onSelect: onEdit },
          { label: "Hapus project", onSelect: onDelete, danger: true },
        ]}
      />
    </div>
  );
  return { onEdit, onDelete, onParentClick, onParentKeyDown };
}

describe("RowActionsMenu", () => {
  it("keeps actions hidden until the trigger is opened", () => {
    renderMenu();
    const trigger = screen.getByRole("button", { name: "Aksi project HB24" });
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();

    fireEvent.click(trigger);
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("menuitem", { name: "Hapus project" })).toHaveClass("is-danger");
  });

  it("runs the chosen action, closes, and does not trigger the parent row", () => {
    const { onDelete, onParentClick } = renderMenu();
    fireEvent.click(screen.getByRole("button", { name: "Aksi project HB24" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Hapus project" }));

    expect(onDelete).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(onParentClick).not.toHaveBeenCalled();
  });

  it("closes on Escape and on outside click", () => {
    renderMenu();
    const trigger = screen.getByRole("button", { name: "Aksi project HB24" });

    fireEvent.click(trigger);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();

    fireEvent.click(trigger);
    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("closes on Escape pressed inside the menu without leaking keys to the row", () => {
    const { onParentKeyDown } = renderMenu();
    const trigger = screen.getByRole("button", { name: "Aksi project HB24" });

    fireEvent.click(trigger);
    fireEvent.keyDown(screen.getByRole("menuitem", { name: "Edit nama project" }), { key: "Escape" });
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();

    fireEvent.keyDown(trigger, { key: "Enter" });
    expect(onParentKeyDown).not.toHaveBeenCalled();
  });
});
