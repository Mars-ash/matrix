import { describe, expect, it } from "vitest";
import {
  collectSubcontRows,
  getMissingSubcontFields,
  getSubcontDeadlineBucket,
  isItemSubcontSent,
  isSubcontArchived,
} from "./subcont-tracking";
import type { Item, Project } from "./types";

function makeItem(partial: Partial<Item>): Item {
  return {
    id: "item-1",
    no: "01",
    description: "Part A",
    dimension: "",
    material: "",
    qty: 1,
    hrc: "",
    controls: [],
    ...partial,
  };
}

describe("subcont-tracking", () => {
  describe("isSubcontArchived", () => {
    const now = 1000000000000;

    it("returns false for non-Done items", () => {
      const item = makeItem({ isSubcont: true, subcontStatus: "In Progress" });
      expect(isSubcontArchived(item, now)).toBe(false);
    });

    it("returns false for Done items done 1 minute ago (< 5 min grace)", () => {
      const item = makeItem({
        isSubcont: true,
        subcontStatus: "Done",
        subcontDoneAt: new Date(now - 1 * 60 * 1000).toISOString(),
      });
      expect(isSubcontArchived(item, now)).toBe(false);
    });

    it("returns true for Done items done 10 minutes ago (> 5 min grace)", () => {
      const item = makeItem({
        isSubcont: true,
        subcontStatus: "Done",
        subcontDoneAt: new Date(now - 10 * 60 * 1000).toISOString(),
      });
      expect(isSubcontArchived(item, now)).toBe(true);
    });

    it("returns true for Done items with no subcontDoneAt timestamp", () => {
      const item = makeItem({
        isSubcont: true,
        subcontStatus: "Done",
        subcontDoneAt: undefined,
      });
      expect(isSubcontArchived(item, now)).toBe(true);
    });
  });

  describe("collectSubcontRows", () => {
    it("returns only items where isSubcont is true", () => {
      const projects: Project[] = [
        {
          id: "p1",
          name: "Project 1",
          customer: "Cust 1",
          jos: [
            {
              id: "j1",
              joNumber: "126.100",
              product: "Die",
              type: "PROGRESSIVE",
              activities: [],
              categories: [
                {
                  id: "c1",
                  label: "PART",
                  kind: "Part",
                  isCustom: false,
                  items: [
                    makeItem({ id: "i1", isSubcont: true }),
                    makeItem({ id: "i2", isSubcont: false }),
                  ],
                },
              ],
            },
          ],
        },
      ];

      const rows = collectSubcontRows(projects);
      expect(rows).toHaveLength(1);
      expect(rows[0].item.id).toBe("i1");
    });
  });

  describe("isItemSubcontSent", () => {
    it("returns true when isSubcont is true", () => {
      const item = makeItem({ isSubcont: true, subcontStatus: "In Progress" });
      expect(isItemSubcontSent(item)).toBe(true);
    });

    it("returns true when control status is In Progress SC", () => {
      const item = makeItem({
        isSubcont: false,
        controls: [{ process: "Machining", status: "In Progress SC", notes: "" }],
      });
      expect(isItemSubcontSent(item, "Machining")).toBe(true);
    });

    it("returns false when isSubcont is false and no SC status", () => {
      const item = makeItem({
        isSubcont: false,
        controls: [{ process: "Machining", status: "Not Started", notes: "" }],
      });
      expect(isItemSubcontSent(item)).toBe(false);
    });
  });
});

describe("getMissingSubcontFields", () => {
  it("lists supplier and target arrival when empty", () => {
    expect(getMissingSubcontFields(makeItem({ subcontStatus: "In Progress" }))).toEqual(["Supplier", "Target Arrival"]);
  });

  it("returns nothing once both are filled", () => {
    expect(
      getMissingSubcontFields(makeItem({ subcontStatus: "In Progress", subcontSupplier: "GEMA", arrivalTargetDate: "2026-12-20" }))
    ).toEqual([]);
  });

  it("does not nag about finished rows", () => {
    expect(getMissingSubcontFields(makeItem({ subcontStatus: "Done" }))).toEqual([]);
  });
});

describe("getSubcontDeadlineBucket", () => {
  const today = new Date(2026, 11, 16);

  it("puts late items under overdue and H-3 through Hari H under urgent", () => {
    expect(getSubcontDeadlineBucket({ subcontStatus: "In Progress", arrivalTargetDate: "2026-12-14" }, today)).toBe("overdue");
    expect(getSubcontDeadlineBucket({ subcontStatus: "In Progress", arrivalTargetDate: "2026-12-16" }, today)).toBe("urgent");
    expect(getSubcontDeadlineBucket({ subcontStatus: "In Progress", arrivalTargetDate: "2026-12-19" }, today)).toBe("urgent");
  });

  it("leaves far-off, undated and finished items out", () => {
    expect(getSubcontDeadlineBucket({ subcontStatus: "In Progress", arrivalTargetDate: "2026-12-20" }, today)).toBeNull();
    expect(getSubcontDeadlineBucket({ subcontStatus: "In Progress" }, today)).toBeNull();
    expect(getSubcontDeadlineBucket({ subcontStatus: "Done", arrivalTargetDate: "2026-12-01" }, today)).toBeNull();
  });
});
