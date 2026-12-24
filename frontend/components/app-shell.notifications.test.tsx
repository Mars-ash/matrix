import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AuthProvider } from "@/lib/auth";
import { useAppState } from "@/lib/store";
import type { Item, Project } from "@/lib/types";
import { AppShell } from "./app-shell";

vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
}));

vi.mock("@/lib/store", () => ({
  useAppState: vi.fn(),
  useAppDispatch: vi.fn(),
}));

function isoDaysFromToday(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${mm}-${dd}`;
}

function subcontItem(id: string, arrivalTargetDate: string): Item {
  return {
    id,
    no: id,
    description: `Part ${id}`,
    dimension: "",
    material: "",
    qty: 1,
    hrc: "",
    controls: [],
    isSubcont: true,
    subcontStatus: "In Progress",
    arrivalTargetDate,
  };
}

function projectWith(items: Item[]): Project {
  return {
    id: "p1",
    name: "HB24",
    customer: "PT Demo",
    jos: [
      {
        id: "jo1",
        joNumber: "126.110",
        product: "Die",
        type: "PROGRESSIVE",
        targetDate: "2026-12-31",
        activities: [],
        categories: [{ id: "c1", label: "PART DIES OP 10", kind: "Part", isCustom: false, items }],
      },
    ],
  };
}

function renderShell(items: Item[]) {
  vi.mocked(useAppState).mockReturnValue({ projects: [projectWith(items)], isHydrated: true });
  render(
    <AuthProvider>
      <AppShell>
        <div>Content</div>
      </AppShell>
    </AuthProvider>
  );
}

describe("AppShell notification bell", () => {
  it("shows no count when nothing is due", () => {
    renderShell([subcontItem("1", isoDaysFromToday(20))]);
    const bell = screen.getByRole("button", { name: "Notifikasi" });
    expect(bell.querySelector(".notif-count")).toBeNull();
  });

  it("shows how many deadlines are near, amber when none is overdue", () => {
    renderShell([subcontItem("1", isoDaysFromToday(2)), subcontItem("2", isoDaysFromToday(0))]);
    const bell = screen.getByRole("button", { name: "Notifikasi: 2 deadline" });
    const badge = bell.querySelector(".notif-count");
    expect(badge).toHaveTextContent("2");
    expect(badge).not.toHaveClass("has-overdue");
  });

  it("counts PO rows by the PO Tracker's target arrival, like its KPI cards", () => {
    const poItem: Item = {
      ...subcontItem("3", ""),
      isSubcont: false,
      subcontStatus: undefined,
      arrivalTargetDate: undefined,
      // Target set from the PO Tracker lives in poTracking, not in control.targetDate.
      controls: [{ process: "Material", status: "In Progress", notes: "", poTracking: { targetArrival: isoDaysFromToday(-2) } }],
    };
    renderShell([poItem]);
    const bell = screen.getByRole("button", { name: "Notifikasi: 1 deadline, 1 overdue" });
    expect(bell.querySelector(".notif-count")).toHaveTextContent("1");
  });

  it("turns red and names the overdue count when something is late", () => {
    renderShell([subcontItem("1", isoDaysFromToday(-1)), subcontItem("2", isoDaysFromToday(1))]);
    const bell = screen.getByRole("button", { name: "Notifikasi: 2 deadline, 1 overdue" });
    expect(bell.querySelector(".notif-count")).toHaveClass("has-overdue");
  });
});
