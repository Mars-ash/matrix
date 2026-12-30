import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { TrialPhotoUploader } from "@/components/trial-photo-uploader";

vi.mock("@/lib/auth", () => ({ useAuth: () => ({ isController: true }) }));

function pick(container: HTMLElement, file: File) {
  const gallery = container.querySelectorAll('input[type="file"]')[1];
  fireEvent.change(gallery, { target: { files: [file] } });
}

describe("TrialPhotoUploader", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("refuses a file type the server does not accept", async () => {
    const onAddPhoto = vi.fn();
    const { container } = render(<TrialPhotoUploader photos={[]} onAddPhoto={onAddPhoto} onRemovePhoto={vi.fn()} />);

    pick(container, new File(["%PDF-1.4"], "drawing.pdf", { type: "application/pdf" }));

    expect((await screen.findByRole("alert")).textContent).toContain("drawing.pdf");
    expect(onAddPhoto).not.toHaveBeenCalled();
  });

  it("refuses a file that does not decode as an image", async () => {
    vi.stubGlobal("Image", class {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(_: string) {
        setTimeout(() => this.onerror?.());
      }
    });
    const onAddPhoto = vi.fn();
    const { container } = render(<TrialPhotoUploader photos={[]} onAddPhoto={onAddPhoto} onRemovePhoto={vi.fn()} />);

    pick(container, new File(["not a picture"], "renamed.jpg", { type: "image/jpeg" }));

    expect((await screen.findByRole("alert")).textContent).toContain("renamed.jpg");
    expect(onAddPhoto).not.toHaveBeenCalled();
  });
});
