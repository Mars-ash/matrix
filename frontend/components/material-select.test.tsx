import React from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { MaterialSelect, MATERIAL_OPTIONS } from "./material-select";

describe("MaterialSelect", () => {
  it("renders with empty value and no placeholder", () => {
    render(<MaterialSelect value="" onChange={vi.fn()} />);
    const btn = screen.getByRole("button", { name: "Pilih Material" });
    expect(btn).toBeInTheDocument();
    expect(btn.textContent).toBe("");
  });

  it("displays selected materials as badges", () => {
    render(<MaterialSelect value="SKS3, SKD11" onChange={vi.fn()} />);
    expect(screen.getByText("SKS3")).toBeInTheDocument();
    expect(screen.getByText("SKD11")).toBeInTheDocument();
  });

  it("opens dropdown and allows multi-selecting options without search box", async () => {
    const user = userEvent.setup();
    const handleChange = vi.fn();
    render(<MaterialSelect value="SKS3" onChange={handleChange} />);

    const btn = screen.getByRole("button", { name: "Pilih Material" });
    await user.click(btn);

    // Options exist
    expect(screen.getByText("S50C")).toBeInTheDocument();
    expect(screen.getByText("SKD11")).toBeInTheDocument();

    // No search input
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();

    // Select S50C
    await user.click(screen.getByText("S50C"));
    expect(handleChange).toHaveBeenCalledWith("SKS3, S50C");
  });

  it("unselects an option when clicked again", async () => {
    const user = userEvent.setup();
    const handleChange = vi.fn();
    render(<MaterialSelect value="SKS3, S50C" onChange={handleChange} />);

    const btn = screen.getByRole("button", { name: "Pilih Material" });
    await user.click(btn);

    // Unselect SKS3
    const option = screen.getAllByText("SKS3")[1]; // dropdown item
    await user.click(option);
    expect(handleChange).toHaveBeenCalledWith("S50C");
  });
});
