"use client";
import React, { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { JoCreateDialog } from "@/components/jo-create-dialog";
import { ProjectCreateDialog } from "@/components/project-create-dialog";
import { ProjectEditDialog } from "@/components/project-edit-dialog";
import { NewItemMenu } from "@/components/new-item-menu";
import { RowActionsMenu } from "@/components/row-actions-menu";
import { NewDataDialog } from "@/components/new-data-dialog";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { PartnerManagementDialog } from "@/components/partner-management-dialog";
import { useAppState, useAppDispatch } from "@/lib/store";
import { LOAD_FAILED_TITLE, LOAD_FAILED_DESCRIPTION } from "@/lib/projects-reload";
import { useAuth } from "@/lib/auth";
import { categoryControls, categoryProgress, joProblemCount, joProgress } from "@/lib/progress";
import type { Project } from "@/lib/types";
import { DashboardSkeleton } from "@/components/skeleton-loader";
import { MainUnifiedSearch } from "@/components/main-unified-search";
import { visibleProjects } from "@/lib/tracker-items";

type JoEntry = Project["jos"][number];

type SortKey =
  | "projectName"
  | "joNumber"
  | "customer"
  | "product"
  | "progress"
  | "problems";

type SortDir = "asc" | "desc";

interface FlatRow {
  key: string;
  project: Project;
  jo: JoEntry | null;
  progress: number;
  problems: number;
}

const STANDARD_MOBILE_SORTS = new Set([
  "default",
  "projectName:asc",
  "joNumber:asc",
  "progress:asc",
  "progress:desc",
  "problems:desc",
]);

const SORT_LABELS: Record<SortKey, string> = {
  projectName: "Project",
  joNumber: "No. JO",
  customer: "Customer",
  product: "Produk",
  progress: "Progress",
  problems: "Problem",
};

function clampProgress(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, Math.round(value)));
}

function getProgressColor(pct: number): string {
  if (pct >= 100) return "var(--color-progress-done)";
  if (pct >= 50) return "var(--color-progress-mid)";
  return "var(--color-progress-low)";
}

function CompanyBadge({ company }: { company?: string | null }) {
  if (!company) return null;
  const variant =
    company === "BMI"
      ? "company-badge-bmi"
      : company === "BKP"
      ? "company-badge-bkp"
      : "company-badge-default";
  return <span className={`company-badge ${variant}`}>{company}</span>;
}

/** Part categories only; each one gets its own line under the JO. */
function partRows(jo: JoEntry | null) {
  return (jo?.categories ?? [])
    .filter((category) => category.kind === "Part")
    .map((category) => {
      const progress = categoryProgress(category);
      return {
        id: category.id,
        label: category.label,
        progress: progress === null ? null : clampProgress(progress),
        problems: categoryControls(category).filter((c) => c.status === "Problem").length,
      };
    });
}

function ProgressBar({ progress }: { progress: number }) {
  const pct = clampProgress(progress);
  const color = getProgressColor(pct);
  const isDone = pct >= 100;
  return (
    <div className="progress-cell">
      <div
        className="progress-track"
        role="progressbar"
        aria-valuenow={pct}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div
          className="progress-fill"
          style={{ width: `${pct}%`, backgroundColor: color }}
        />
      </div>
      <span
        className="progress-label"
        style={isDone ? { color: "var(--color-progress-done-text)" } : undefined}
      >
        {pct}%
      </span>
    </div>
  );
}

export default function DashboardPage() {
  const router = useRouter();
  const { projects: allProjects, isHydrated, loadError } = useAppState();
  const projects = useMemo(() => visibleProjects(allProjects), [allProjects]);
  const dispatch = useAppDispatch();
  const { isController } = useAuth();

  const [createOpen, setCreateOpen] = useState(false);
  const [createProjectOpen, setCreateProjectOpen] = useState(false);
  const [createJoProjectId, setCreateJoProjectId] = useState<string | undefined>(undefined);
  const [newDataOpen, setNewDataOpen] = useState(false);
  const [partnerDialogOpen, setPartnerDialogOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [projectFilter, setProjectFilter] = useState("");
  const [customerFilter, setCustomerFilter] = useState("");
  const [problemFilter, setProblemFilter] = useState<"" | "yes" | "no">("");
  const [sortKey, setSortKey] = useState<SortKey | null>(null);
  const [sortDir, setSortDir] = useState<SortDir>("asc");
  const [deleteProjectTarget, setDeleteProjectTarget] = useState<Project | null>(null);
  const [editProjectTarget, setEditProjectTarget] = useState<Project | null>(null);

  const totalArchivedJos = useMemo(
    () => projects.flatMap((p) => p.jos).filter((j) => Boolean(j.finishDate)).length,
    [projects]
  );

  const activeProjects = useMemo(
    () =>
      projects
        .map((p) => {
          const activeJos = p.jos.filter((jo) => !jo.finishDate);
          return { ...p, jos: activeJos, totalOriginalJos: p.jos.length };
        })
        .filter((p) => p.totalOriginalJos === 0 || p.jos.length > 0),
    [projects]
  );

  const allActiveRows = useMemo<FlatRow[]>(() => {
    const rows: FlatRow[] = [];
    for (const project of activeProjects) {
      if (project.jos.length === 0) {
        rows.push({
          key: `project-${project.id}`,
          project,
          jo: null,
          progress: 0,
          problems: 0,
        });
      } else {
        for (const jo of project.jos) {
          rows.push({
            key: `jo-${project.id}-${jo.id}`,
            project,
            jo,
            progress: clampProgress(joProgress(jo) ?? 0),
            problems: joProblemCount(jo),
          });
        }
      }
    }
    return rows;
  }, [activeProjects]);

  const totalActiveJos = useMemo(
    () => allActiveRows.filter((r) => r.jo !== null).length,
    [allActiveRows]
  );

  const totalActiveProblems = useMemo(
    () => allActiveRows.reduce((sum, r) => sum + r.problems, 0),
    [allActiveRows]
  );

  const customerOptions = useMemo(
    () =>
      Array.from(new Set(activeProjects.map((p) => p.customer))).sort((a, b) =>
        a.localeCompare(b, "id")
      ),
    [activeProjects]
  );

  // A selection that no longer exists (deleted or archived) falls back to "all".
  const activeProjectFilter = activeProjects.some((p) => p.id === projectFilter)
    ? projectFilter
    : "";
  const activeCustomerFilter = customerOptions.includes(customerFilter) ? customerFilter : "";

  const displayedRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = allActiveRows.filter((row) => {
      if (activeProjectFilter && row.project.id !== activeProjectFilter) return false;
      if (activeCustomerFilter && row.project.customer !== activeCustomerFilter) return false;
      if (problemFilter && (row.problems > 0) !== (problemFilter === "yes")) return false;
      if (!q) return true;
      const { project, jo } = row;
      const projectMatches =
        project.name.toLowerCase().includes(q) ||
        project.customer.toLowerCase().includes(q) ||
        (project.company ? project.company.toLowerCase().includes(q) : false);
      if (projectMatches) return true;
      if (!jo) return false;
      return (
        jo.joNumber.toLowerCase().includes(q) ||
        jo.product.toLowerCase().includes(q) ||
        jo.type.toLowerCase().includes(q)
      );
    });

    if (!sortKey) return filtered;

    return [...filtered].sort((a, b) => {
      if (sortKey !== "projectName" && sortKey !== "customer") {
        if (!a.jo && b.jo) return 1;
        if (a.jo && !b.jo) return -1;
      }

      let cmp = 0;
      switch (sortKey) {
        case "projectName":
          cmp = a.project.name.localeCompare(b.project.name, "id", {
            sensitivity: "base",
          });
          break;
        case "joNumber":
          cmp = (a.jo?.joNumber ?? "").localeCompare(b.jo?.joNumber ?? "", "id", {
            numeric: true,
            sensitivity: "base",
          });
          break;
        case "customer":
          cmp = a.project.customer.localeCompare(b.project.customer, "id", {
            sensitivity: "base",
          });
          break;
        case "product":
          cmp = (a.jo?.product ?? "").localeCompare(b.jo?.product ?? "", "id", {
            sensitivity: "base",
          });
          break;
        case "progress":
          cmp = a.progress - b.progress;
          break;
        case "problems":
          cmp = a.problems - b.problems;
          break;
      }
      return sortDir === "asc" ? cmp : -cmp;
    });
  }, [
    allActiveRows,
    searchQuery,
    activeProjectFilter,
    activeCustomerFilter,
    problemFilter,
    sortKey,
    sortDir,
  ]);

  if (isHydrated === false) {
    return (
      <AppShell breadcrumbs={[{ label: "Dashboard" }]}>
        <DashboardSkeleton />
      </AppShell>
    );
  }

  const handleSort = (key: SortKey) => {
    if (sortKey !== key) {
      setSortKey(key);
      setSortDir("asc");
    } else if (sortDir === "asc") {
      setSortDir("desc");
    } else {
      setSortKey(null);
      setSortDir("asc");
    }
  };

  const handleMobileSortChange = (value: string) => {
    if (value === "default") {
      setSortKey(null);
      setSortDir("asc");
      return;
    }
    const [key, dir] = value.split(":") as [SortKey, SortDir];
    setSortKey(key);
    setSortDir(dir === "desc" ? "desc" : "asc");
  };

  const navigateToJo = (row: FlatRow) => {
    if (!row.jo) return;
    router.push(`/projects/${row.project.id}/jos/${row.jo.id}`);
  };

  const handleRowKeyDown = (e: React.KeyboardEvent, row: FlatRow) => {
    if (!row.jo) return;
    if (e.key === "Enter" || e.key === " ") {
      const target = e.target as HTMLElement;
      if (target !== e.currentTarget && target.closest('button, a, [role="menu"]')) {
        return;
      }
      e.preventDefault();
      navigateToJo(row);
    }
  };

  const handleRowClick = (e: React.MouseEvent, row: FlatRow) => {
    if (!row.jo) return;
    const target = e.target as HTMLElement;
    if (target.closest('button, a, [role="menu"], [role="menuitem"]')) {
      return;
    }
    navigateToJo(row);
  };

  const renderSortTh = (key: SortKey, label: string, className?: string) => {
    const isActive = sortKey === key;
    const ariaSort = isActive
      ? sortDir === "asc"
        ? "ascending"
        : "descending"
      : "none";
    const indicator = !isActive ? "↕" : sortDir === "asc" ? "▲" : "▼";

    return (
      <th aria-sort={ariaSort} className={className}>
        <button
          type="button"
          className={`sort-th-btn ${isActive ? "is-active" : ""}`}
          onClick={() => handleSort(key)}
        >
          <span>{label}</span>
          <span className="sort-indicator" aria-hidden="true">
            {indicator}
          </span>
        </button>
      </th>
    );
  };

  const mobileSortValue = sortKey ? `${sortKey}:${sortDir}` : "default";
  const hasCustomMobileSort = !STANDARD_MOBILE_SORTS.has(mobileSortValue);

  const emptyMessage =
    projects.length === 0 && loadError
      ? `${LOAD_FAILED_TITLE}. ${LOAD_FAILED_DESCRIPTION}`
      : projects.length === 0
      ? "Belum ada project. Buat project baru untuk memulai."
      : totalArchivedJos > 0 && activeProjects.length === 0
      ? "Semua Job Order telah selesai dan tersimpan di Arsip."
      : problemFilter === "yes" &&
        !activeProjectFilter &&
        !activeCustomerFilter &&
        !searchQuery.trim()
      ? "Tidak ada JO dengan problem saat ini."
      : "Tidak ada project atau JO yang sesuai dengan pencarian.";

  const hasFilters = Boolean(
    activeProjectFilter || activeCustomerFilter || problemFilter || searchQuery.trim()
  );

  const resetFilters = () => {
    setProjectFilter("");
    setCustomerFilter("");
    setProblemFilter("");
    setSearchQuery("");
  };

  return (
    <AppShell breadcrumbs={[{ label: "Dashboard" }]}>
      <div className="dashboard-top">
        {/* Header row (Desktop: single row | Mobile: Title + Arsip + New row 1, Search row 2) */}
        <div className="dashboard-header">
          <div className="dashboard-title-block">
            <h1>Project Control</h1>
            <p className="dashboard-subtitle">
              {activeProjects.length} project · {totalActiveJos} JO
              {totalActiveProblems > 0 && (
                <button
                  type="button"
                  className={`dashboard-problem-toggle ${problemFilter === "yes" ? "is-active" : ""}`}
                  aria-pressed={problemFilter === "yes"}
                  title={
                    problemFilter === "yes"
                      ? "Tampilkan semua JO"
                      : "Filter hanya JO dengan problem"
                  }
                  onClick={() => setProblemFilter((v) => (v === "yes" ? "" : "yes"))}
                >
                  {totalActiveProblems} problem
                </button>
              )}
            </p>
          </div>

          <div className="dashboard-controls">
            <Link
              href="/archive"
              className="btn btn-secondary btn-sm dashboard-archive-btn"
              title="Buka halaman arsip project & JO yang sudah selesai"
            >
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                style={{ flexShrink: 0 }}
                aria-hidden="true"
              >
                <polyline points="21 8 21 21 3 21 3 8" />
                <rect x="1" y="3" width="22" height="5" />
                <line x1="10" y1="12" x2="14" y2="12" />
              </svg>
              <span>Arsip</span>
              {totalArchivedJos > 0 && (
                <span className="dashboard-archive-count">{totalArchivedJos}</span>
              )}
            </Link>

            <MainUnifiedSearch
              projects={projects}
              value={searchQuery}
              onChange={setSearchQuery}
            />

            {isController && (
              <div className="dashboard-new-btn">
                <NewItemMenu
                  onNewProject={() => setCreateProjectOpen(true)}
                  onNewJo={() => setCreateOpen(true)}
                  onNewData={() => setNewDataOpen(true)}
                  onManagePartners={() => setPartnerDialogOpen(true)}
                />
              </div>
            )}
          </div>
        </div>

        <div className="dashboard-filters">
          <label className="dashboard-filter">
            <span>Project</span>
            <select
              className="select"
              value={activeProjectFilter}
              onChange={(e) => setProjectFilter(e.target.value)}
            >
              <option value="">Semua project</option>
              {activeProjects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <label className="dashboard-filter">
            <span>Customer</span>
            <select
              className="select"
              value={activeCustomerFilter}
              onChange={(e) => setCustomerFilter(e.target.value)}
            >
              <option value="">Semua customer</option>
              {customerOptions.map((customer) => (
                <option key={customer} value={customer}>
                  {customer}
                </option>
              ))}
            </select>
          </label>
          <label className="dashboard-filter">
            <span>Problem</span>
            <select
              className="select"
              value={problemFilter}
              onChange={(e) => setProblemFilter(e.target.value as "" | "yes" | "no")}
            >
              <option value="">Semua</option>
              <option value="yes">Ada problem</option>
              <option value="no">Tanpa problem</option>
            </select>
          </label>
          <label className="dashboard-filter is-sort">
            <span>Urutkan</span>
            <select
              className="select"
              aria-label="Urutkan daftar JO"
              value={mobileSortValue}
              onChange={(e) => handleMobileSortChange(e.target.value)}
            >
              <option value="default">Default</option>
              <option value="projectName:asc">Project (A–Z)</option>
              <option value="joNumber:asc">No. JO (A–Z)</option>
              <option value="progress:asc">Progress (Terendah)</option>
              <option value="progress:desc">Progress (Tertinggi)</option>
              <option value="problems:desc">Problem (Terbanyak)</option>
              {hasCustomMobileSort && sortKey && (
                <option value={mobileSortValue}>
                  {SORT_LABELS[sortKey]} ({sortDir === "asc" ? "A–Z / ↑" : "Z–A / ↓"})
                </option>
              )}
            </select>
          </label>
          {hasFilters && (
            <button type="button" className="btn btn-secondary btn-sm" onClick={resetFilters}>
              Reset filter
            </button>
          )}
        </div>
      </div>

      {/* Desktop View: flat table, one group of rows per JO */}
      <div className="desktop-table-view">
        {displayedRows.length === 0 ? (
          <div className="dashboard-empty-state">
            <p>{emptyMessage}</p>
          </div>
        ) : (
          <div className="flat-table-scroll">
            <table className="flat-control-table">
              <colgroup>
                {/* Kolom pendek dikunci; Customer, Produk, Proses, Progress berbagi sisa lebar sama rata */}
                <col style={{ width: 150 }} />
                <col style={{ width: 100 }} />
                <col />
                <col />
                <col />
                <col />
                <col style={{ width: 110 }} />
                {isController && <col style={{ width: 64 }} />}
              </colgroup>
              <thead>
                <tr>
                  {renderSortTh("projectName", "Project")}
                  {renderSortTh("joNumber", "No. JO", "col-jo")}
                  {renderSortTh("customer", "Customer")}
                  {renderSortTh("product", "Produk")}
                  <th className="col-category">Proses</th>
                  {renderSortTh("progress", "Progress", "col-progress")}
                  {renderSortTh("problems", "Problem", "col-problem")}
                  {isController && <th className="col-actions">Aksi</th>}
                </tr>
              </thead>
              <tbody>
                {displayedRows.map((row) => {
                  const isClickable = row.jo !== null;
                  const parts = partRows(row.jo);
                  const span = 1 + parts.length;
                  return (
                    <React.Fragment key={row.key}>
                    <tr
                      className={isClickable ? "is-clickable" : undefined}
                      onClick={isClickable ? (e) => handleRowClick(e, row) : undefined}
                      onKeyDown={isClickable ? (e) => handleRowKeyDown(e, row) : undefined}
                      role={isClickable ? "link" : undefined}
                      tabIndex={isClickable ? 0 : undefined}
                      aria-label={
                        row.jo
                          ? `Buka JO ${row.jo.joNumber} — ${row.jo.product}`
                          : undefined
                      }
                    >
                      <td rowSpan={span}>
                        <div className="project-name-cell">
                          <span className="project-name-text">{row.project.name}</span>
                          <CompanyBadge company={row.project.company} />
                        </div>
                      </td>
                      <td rowSpan={span} className="col-jo">
                        {row.jo ? (
                          <span className="jo-mono-cell">{row.jo.joNumber}</span>
                        ) : (
                          <span className="cell-muted">—</span>
                        )}
                      </td>
                      <td rowSpan={span}>{row.project.customer}</td>
                      <td rowSpan={span}>
                        {row.jo ? (
                          row.jo.product
                        ) : (
                          <span className="cell-muted is-italic">Belum ada JO</span>
                        )}
                      </td>
                      <td className="col-category">
                        {row.jo ? <strong>Keseluruhan</strong> : <span className="cell-muted">—</span>}
                      </td>
                      <td className="col-progress">
                        {row.jo ? (
                          <ProgressBar progress={row.progress} />
                        ) : (
                          <span className="cell-muted">—</span>
                        )}
                      </td>
                      <td className="col-problem">
                        {row.problems > 0 ? (
                          <span className="problem-pill">{row.problems} problem</span>
                        ) : (
                          <span className="cell-muted">—</span>
                        )}
                      </td>
                      {isController && (
                        <td rowSpan={span} className="col-actions actions-cell">
                          <RowActionsMenu
                            label={`Aksi project ${row.project.name}`}
                            actions={[
                              {
                                label: "Edit nama project",
                                onSelect: () => setEditProjectTarget(row.project),
                              },
                              {
                                label: "Hapus project",
                                onSelect: () => setDeleteProjectTarget(row.project),
                                danger: true,
                              },
                            ]}
                          />
                        </td>
                      )}
                    </tr>
                    {parts.map((part) => (
                      <tr key={part.id} className="is-clickable part-row" onClick={(e) => handleRowClick(e, row)}>
                        <td className="col-category">{part.label}</td>
                        <td className="col-progress">
                          {part.progress === null ? (
                            <span className="cell-muted">—</span>
                          ) : (
                            <ProgressBar progress={part.progress} />
                          )}
                        </td>
                        <td className="col-problem">
                          {part.problems > 0 ? (
                            <span className="problem-pill">{part.problems} problem</span>
                          ) : (
                            <span className="cell-muted">—</span>
                          )}
                        </td>
                      </tr>
                    ))}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Mobile View: Compact Cards (Zero <table>) */}
      <div className="mobile-cards-view">
        {displayedRows.length === 0 ? (
          <div className="dashboard-empty-state">
            <p>{emptyMessage}</p>
          </div>
        ) : (
          displayedRows.map((row) => {
            const isClickable = row.jo !== null;
            return (
              <article
                key={row.key}
                className={`mobile-jo-card ${isClickable ? "is-clickable" : ""}`}
                onClick={isClickable ? (e) => handleRowClick(e, row) : undefined}
                onKeyDown={isClickable ? (e) => handleRowKeyDown(e, row) : undefined}
                role={isClickable ? "link" : undefined}
                tabIndex={isClickable ? 0 : undefined}
                aria-label={
                  row.jo
                    ? `Buka JO ${row.jo.joNumber} — ${row.jo.product}`
                    : undefined
                }
              >
                <div className="mobile-jo-card-head">
                  <div className="mobile-jo-card-main">
                    <div className="mobile-jo-card-title-row">
                      <span className="mobile-jo-card-title">{row.project.name}</span>
                      <CompanyBadge company={row.project.company} />
                    </div>
                    <div className="mobile-jo-card-meta">
                      {row.jo ? (
                        <>
                          <span className="jo-mono-cell">{row.jo.joNumber}</span>
                          <span aria-hidden="true">·</span>
                          <span>{row.project.customer}</span>
                          <span aria-hidden="true">·</span>
                          <span>{row.jo.product}</span>
                        </>
                      ) : (
                        <>
                          <span>{row.project.customer}</span>
                          <span aria-hidden="true">·</span>
                          <span className="is-italic">Belum ada JO</span>
                        </>
                      )}
                    </div>
                  </div>

                  {isController && (
                    <div className="mobile-jo-card-actions">
                      <RowActionsMenu
                        label={`Aksi project ${row.project.name}`}
                        actions={[
                          {
                            label: "Edit nama project",
                            onSelect: () => setEditProjectTarget(row.project),
                          },
                          {
                            label: "Hapus project",
                            onSelect: () => setDeleteProjectTarget(row.project),
                            danger: true,
                          },
                        ]}
                      />
                    </div>
                  )}
                </div>

                {row.jo && (
                  <div className="mobile-jo-card-foot">
                    {[
                      {
                        id: "total",
                        label: "Keseluruhan",
                        progress: row.progress,
                        problems: row.problems,
                      },
                      ...partRows(row.jo),
                    ].map((line) => (
                      <div
                        key={line.id}
                        className={`mobile-part-row ${line.id === "total" ? "is-total" : ""}`}
                      >
                        <span>{line.label}</span>
                        {line.progress === null ? (
                          <span className="cell-muted">—</span>
                        ) : (
                          <ProgressBar progress={line.progress} />
                        )}
                        {line.problems > 0 ? (
                          <span className="problem-pill">{line.problems} problem</span>
                        ) : (
                          <span className="cell-muted">—</span>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </article>
            );
          })
        )}
      </div>

      {/* Existing dialogs untouched */}
      <ProjectCreateDialog
        open={createProjectOpen}
        onClose={() => setCreateProjectOpen(false)}
        onCreated={(newId) => {
          setCreateProjectOpen(false);
          setCreateJoProjectId(newId);
          setCreateOpen(true);
        }}
      />
      <JoCreateDialog
        open={createOpen}
        onClose={() => {
          setCreateOpen(false);
          setCreateJoProjectId(undefined);
        }}
        projectId={createJoProjectId}
      />
      <NewDataDialog
        open={newDataOpen}
        onClose={() => setNewDataOpen(false)}
      />
      <PartnerManagementDialog
        open={partnerDialogOpen}
        onClose={() => setPartnerDialogOpen(false)}
      />

      {/* Edit Project Name */}
      <ProjectEditDialog
        open={Boolean(editProjectTarget)}
        project={editProjectTarget}
        onClose={() => setEditProjectTarget(null)}
      />

      {/* Confirm Delete Project */}
      <ConfirmDialog
        open={!!deleteProjectTarget}
        onClose={() => setDeleteProjectTarget(null)}
        onConfirm={() => {
          if (deleteProjectTarget) {
            dispatch({ type: "DELETE_PROJECT", projectId: deleteProjectTarget.id });
            setDeleteProjectTarget(null);
          }
        }}
        title="Hapus Project"
        message={
          deleteProjectTarget ? (
            <span>
              Hapus project <strong>{deleteProjectTarget.name}</strong> dan seluruh isinya?
            </span>
          ) : null
        }
        confirmText="Hapus"
      />
    </AppShell>
  );
}
