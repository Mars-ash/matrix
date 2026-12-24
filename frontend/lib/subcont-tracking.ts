import type { Category, Control, Item, JO, Project } from "./types";
import { getCalendarDayDiff } from "./format";

export interface SubcontRow {
  project: Project;
  jo: JO;
  category: Category;
  item: Item;
  arrivalControl?: Control;
  originalIndex: number;
}

export const FIVE_MINUTES_MS = 5 * 60 * 1000;

export function collectSubcontRows(projects: Project[]): SubcontRow[] {
  const rows: SubcontRow[] = [];
  let itemCounter = 0;

  for (const project of projects) {
    for (const jo of project.jos) {
      for (const category of jo.categories) {
        for (const item of category.items) {
          if (item.isSubcont) {
            rows.push({
              project,
              jo,
              category,
              item,
              arrivalControl: item.controls.find((c) => c.process === "Arrival"),
              originalIndex: itemCounter++,
            });
          }
        }
      }
    }
  }
  return rows;
}

export function isSubcontArchived(item: Item, now: number): boolean {
  if (item.subcontStatus !== "Done") return false;
  if (!item.subcontDoneAt) return true;
  return now - new Date(item.subcontDoneAt).getTime() > FIVE_MINUTES_MS;
}

export function isItemSubcontSent(item: Item, process?: string): boolean {
  if (item.isSubcont) return true;
  if (process) {
    const ctrl = item.controls.find((c) => c.process === process);
    if (ctrl?.status === "In Progress SC") return true;
  }
  return item.controls.some((c) => c.status === "In Progress SC");
}

/** Labels of the fields a still-open subcont row needs before it can be tracked properly. */
export function getMissingSubcontFields(item: Pick<Item, "subcontStatus" | "subcontSupplier" | "arrivalTargetDate">): string[] {
  if (item.subcontStatus === "Done") return [];
  const missing: string[] = [];
  if (!item.subcontSupplier?.trim()) missing.push("Supplier");
  if (!item.arrivalTargetDate) missing.push("Target Arrival");
  return missing;
}

/** Which deadline KPI an item counts toward; the same rule the SC Tracker cards and filter use. */
export function getSubcontDeadlineBucket(
  item: Pick<Item, "subcontStatus" | "arrivalTargetDate">,
  today: Date = new Date()
): "urgent" | "overdue" | null {
  if (item.subcontStatus === "Done" || !item.arrivalTargetDate) return null;
  const diffDays = getCalendarDayDiff(item.arrivalTargetDate, today);
  if (diffDays === null) return null;
  if (diffDays < 0) return "overdue";
  if (diffDays <= 3) return "urgent";
  return null;
}
