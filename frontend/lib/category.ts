// ---------------------------------------------------------------------------
// Category → process mapping and helpers.
// ---------------------------------------------------------------------------
import type {
  CategoryKind,
  ProcessName,
  StandardCategoryKey,
  PartCategoryKey,
  ComponentCategoryKey,
  Control,
} from "./types";
import {
  PART_CATEGORIES,
  COMPONENT_CATEGORIES,
  PART_PROCESSES,
  COMPONENT_PROCESSES,
} from "./types";
import { uid } from "./format";

/** Determine the kind of a standard category key. */
export function categoryKind(key: StandardCategoryKey): CategoryKind {
  if ((PART_CATEGORIES as readonly string[]).includes(key)) return "Part";
  return "Component";
}

/** Return the process names for a given category kind. */
export function processesForKind(kind: CategoryKind): readonly ProcessName[] {
  return kind === "Part" ? PART_PROCESSES : COMPONENT_PROCESSES;
}

/** Return the process names for a standard category key. */
export function processesForCategory(key: StandardCategoryKey): readonly ProcessName[] {
  return processesForKind(categoryKind(key));
}

/** Check whether a key belongs to the Part group. */
export function isPartCategory(key: string): key is PartCategoryKey {
  return (PART_CATEGORIES as readonly string[]).includes(key);
}

/** Check whether a key belongs to the Component group. */
export function isComponentCategory(key: string): key is ComponentCategoryKey {
  return (COMPONENT_CATEGORIES as readonly string[]).includes(key);
}

/**
 * Create default controls for a new item. Every process starts as `Not Started`;
 * the admin sets the ones a part does not go through to `-`. Starting from `-`
 * would count an unplanned process as "not needed" and overstate progress.
 */
export function defaultControls(kind: CategoryKind): Control[] {
  const processes = processesForKind(kind);
  return processes.map((process) => ({
    id: uid(),
    process,
    status: "Not Started" as const,
    notes: "",
  }));
}

/** Suggested category names for Part kind. */
export const COMMON_PART_SUGGESTIONS = [
  "Part",
  "Part Dies OP 10",
  "Part Dies OP 20",
  "Part Dies OP 30",
  "Part Dies OP 40",
  "Part Dies OP 50",
  "Part Dies",
  "Part RH",
  "Part LH",
  "Part Jig",
] as const;

/** Suggested category names for Component kind. */
export const COMMON_COMPONENT_SUGGESTIONS = [
  "Component",
  "Component Dies OP 10",
  "Component Dies OP 20",
  "Component Dies OP 30",
  "Component Dies OP 40",
  "Component Dies OP 50",
  "Component Dies",
  "Component Standard",
  "Component RH",
  "Component LH",
  "Component Jig",
] as const;
