"use client";
import React, { useState, useEffect, useMemo, Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { useAppState, useAppDispatch } from "@/lib/store";
import { LOAD_FAILED_TITLE, LOAD_FAILED_DESCRIPTION } from "@/lib/projects-reload";
import type { Item, Project, JO, Category, Control, ControlStatus } from "@/lib/types";
import { SUBCONT_SUPPLIERS } from "@/lib/types";
import { api } from "@/lib/api-client";
import { EmptyState } from "@/components/empty-state";
import { Dialog } from "@/components/dialog";
import { StatusSelect } from "@/components/status-select";
import { TrackerTableSkeleton } from "@/components/skeleton-loader";
import { TrackerAddItemDialog } from "@/components/tracker-add-item-dialog";
import { TrackerCard, TrackerEditButton } from "@/components/tracker-card";
import { TrackerEditDialog, type TrackerEditValues } from "@/components/tracker-edit-dialog";
import { useIsMobile } from "@/lib/use-is-mobile";
import { UNASSIGNED_JO_LABEL } from "@/lib/tracker-items";
import { formatDisplayDate, getCalendarDayDiff } from "@/lib/format";
import { useAuth } from "@/lib/auth";
import {
  type SubcontRow,
  collectSubcontRows,
  isSubcontArchived,
  getMissingSubcontFields,
} from "@/lib/subcont-tracking";

type GroupMode = "none" | "jo" | "supplier";
type SortMode = "newest" | "oldest" | "deadline" | "jo" | "supplier" | "qty";

const SUBCONT_STATUSES: ControlStatus[] = ["In Progress", "Done", "Problem"];

function getNotification(targetDate?: string, subcontStatus?: string): { text: string; color: string; diffDays: number } | null {
  if (!targetDate || subcontStatus === "Done") return null;

  const diffDays = getCalendarDayDiff(targetDate);
  if (diffDays === null) return null;

  if (diffDays < 0) {
    return { text: `Overdue ${Math.abs(diffDays)}d`, color: "var(--color-status-problem)", diffDays };
  } else if (diffDays === 0) {
    return { text: "Hari H", color: "var(--color-status-in-progress)", diffDays };
  } else if (diffDays <= 3) {
    return { text: `H-${diffDays}`, color: "var(--color-status-in-progress)", diffDays };
  }

  return null;
}


function SubcontTrackingContent() {
  const { projects, isHydrated, loadError } = useAppState();
  const dispatch = useAppDispatch();
  const searchParams = useSearchParams();
  const { isController } = useAuth();

  const [isAddOpen, setIsAddOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [groupMode, setGroupMode] = useState<GroupMode>("none");
  const [sortMode, setSortMode] = useState<SortMode>("newest");
  const [currentTime, setCurrentTime] = useState(() => Date.now());
  const [highlightedItemId, setHighlightedItemId] = useState<string | null>(null);
  const [scSuppliers, setScSuppliers] = useState<string[]>(Array.from(SUBCONT_SUPPLIERS));

  useEffect(() => {
    let isMounted = true;
    api.getPartners("supplier_subcont", "active")
      .then((data) => {
        if (isMounted && data.length > 0) {
          setScSuppliers(data.map((p) => p.name));
        }
      })
      .catch(() => {});
    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(() => {
    setCurrentTime(Date.now());
    const interval = setInterval(() => {
      setCurrentTime(Date.now());
    }, 10000);
    return () => clearInterval(interval);
  }, []);

  // Clear highlight animation after 2.5s
  useEffect(() => {
    if (!highlightedItemId) return;
    const timer = setTimeout(() => setHighlightedItemId(null), 2500);
    return () => clearTimeout(timer);
  }, [highlightedItemId]);

  // Handle direct item jump from notifications or URL
  useEffect(() => {
    const targetItemId = searchParams.get("item");
    if (targetItemId) {
      setHighlightedItemId(targetItemId);
      setTimeout(() => {
        const el = document.getElementById(`subcont-item-${targetItemId}`);
        if (el) {
          el.scrollIntoView({ behavior: "smooth", block: "center" });
        }
      }, 150);
    }

    const q = searchParams.get("search") || searchParams.get("q");
    if (q) {
      setSearchQuery(q);
    }
  }, [searchParams]);

  const [editingRow, setEditingRow] = useState<SubcontRow | null>(null);
  const [viewingNotesRow, setViewingNotesRow] = useState<SubcontRow | null>(null);
  const isMobile = useIsMobile();

  const [selectedItemIds, setSelectedItemIds] = useState<Set<string>>(new Set());
  const [isBulkStatusOpen, setIsBulkStatusOpen] = useState(false);
  const [bulkStatus, setBulkStatus] = useState<"In Progress" | "Done" | "Problem">("Done");
  const [bulkProblemNotes, setBulkProblemNotes] = useState("");

  const toggleSelectRow = (itemId: string) => {
    setSelectedItemIds((prev) => {
      const next = new Set(prev);
      if (next.has(itemId)) next.delete(itemId);
      else next.add(itemId);
      return next;
    });
  };

  const toggleSelectAll = (tableRows: SubcontRow[]) => {
    const tableIds = tableRows.map((r) => r.item.id);
    const allSelected = tableIds.length > 0 && tableIds.every((id) => selectedItemIds.has(id));
    setSelectedItemIds((prev) => {
      const next = new Set(prev);
      if (allSelected) {
        tableIds.forEach((id) => next.delete(id));
      } else {
        tableIds.forEach((id) => next.add(id));
      }
      return next;
    });
  };

  // Collect all items marked as Subcont
  const rawSubcontRows = useMemo(() => collectSubcontRows(projects), [projects]);
  const doneCount = useMemo(() => rawSubcontRows.filter((r) => r.item.subcontStatus === "Done").length, [rawSubcontRows]);

  // Filter 1: Exclude items marked "Done" that are older than 5 minutes
  const activeSubcontRows = rawSubcontRows.filter((row) => !isSubcontArchived(row.item, currentTime));

  // Calculate KPI Counts from active list
  let totalActive = 0;
  let totalUrgent = 0;
  let totalOverdue = 0;

  for (const row of activeSubcontRows) {
    if (row.item.subcontStatus !== "Done") {
      totalActive++;
      const notif = getNotification(row.item.arrivalTargetDate, row.item.subcontStatus);
      if (notif) {
        if (notif.diffDays < 0) {
          totalOverdue++;
        } else if (notif.diffDays <= 3) {
          totalUrgent++;
        }
      }
    }
  }

  // Filter 2: Search Query
  const filteredRows = activeSubcontRows.filter((row) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    const processName = (
      row.item.subcontProcess ||
      row.item.controls.find((c) => c.status === "In Progress SC")?.process ||
      ""
    ).toLowerCase();
    return (
      row.jo.joNumber.toLowerCase().includes(q) ||
      row.item.description.toLowerCase().includes(q) ||
      row.item.no.toLowerCase().includes(q) ||
      (row.item.subcontSupplier || "").toLowerCase().includes(q) ||
      processName.includes(q)
    );
  });

  // Sorting
  const sortedRows = [...filteredRows].sort((a, b) => {
    if (sortMode === "newest") {
      const dateA = a.item.subcontDispatchDate ? new Date(a.item.subcontDispatchDate).getTime() : 0;
      const dateB = b.item.subcontDispatchDate ? new Date(b.item.subcontDispatchDate).getTime() : 0;
      if (dateB !== dateA) return dateB - dateA;
      return b.originalIndex - a.originalIndex;
    }
    if (sortMode === "oldest") {
      const dateA = a.item.subcontDispatchDate ? new Date(a.item.subcontDispatchDate).getTime() : 0;
      const dateB = b.item.subcontDispatchDate ? new Date(b.item.subcontDispatchDate).getTime() : 0;
      if (dateA !== dateB) {
        if (!dateA) return 1;
        if (!dateB) return -1;
        return dateA - dateB;
      }
      return a.originalIndex - b.originalIndex;
    }
    if (sortMode === "deadline") {
      const timeA = a.item.arrivalTargetDate ? new Date(a.item.arrivalTargetDate).getTime() : Infinity;
      const timeB = b.item.arrivalTargetDate ? new Date(b.item.arrivalTargetDate).getTime() : Infinity;
      return timeA - timeB;
    }
    if (sortMode === "jo") {
      return a.jo.joNumber.localeCompare(b.jo.joNumber);
    }
    if (sortMode === "supplier") {
      return (a.item.subcontSupplier || "").localeCompare(b.item.subcontSupplier || "");
    }
    if (sortMode === "qty") {
      return (b.item.qty || 0) - (a.item.qty || 0);
    }
    return 0;
  });

  // Table Renderer helper
  const handleSaveEdit = (values: TrackerEditValues) => {
    if (!editingRow) return;
    const row = editingRow;
    dispatch({
      type: "UPDATE_ITEM_SUBCONT",
      projectId: row.project.id,
      joId: row.jo.id,
      categoryId: row.category.id,
      itemId: row.item.id,
      isSubcont: true,
      subcontSupplier: values.supplier,
      arrivalTargetDate: values.targetArrival,
      subcontNotes: values.notes,
      qty: values.qty !== (row.item.qty ?? 1) ? values.qty : undefined,
    });
    setEditingRow(null);
  };

  const getProcessName = (row: SubcontRow) =>
    row.item.subcontProcess || row.item.controls.find((c) => c.status === "In Progress SC")?.process || "";

  const renderJoLink = (row: SubcontRow) =>
    row.project.isSystem ? (
      <span style={{ color: "var(--color-text-muted)" }}>{UNASSIGNED_JO_LABEL}</span>
    ) : (
      <Link
        href={`/projects/${row.project.id}/jos/${row.jo.id}`}
        style={{ color: "var(--color-accent)", textDecoration: "none", fontWeight: 600 }}
      >
        {row.jo.joNumber}
      </Link>
    );

  const renderStatus = (row: SubcontRow) => (
    <StatusSelect
      value={(row.item.subcontStatus as ControlStatus) || "In Progress"}
      notes={row.item.subcontNotes || ""}
      allowedStatuses={SUBCONT_STATUSES}
      onChange={(status, problemNotes) => {
        dispatch({
          type: "UPDATE_ITEM_SUBCONT",
          projectId: row.project.id,
          joId: row.jo.id,
          categoryId: row.category.id,
          itemId: row.item.id,
          isSubcont: true,
          subcontStatus: status as "In Progress" | "Done" | "Problem",
          subcontNotes: status === "Problem" ? problemNotes.trim() : (row.item.subcontNotes || ""),
        });
      }}
    />
  );

  const renderRowAction = (row: SubcontRow, missing: string[]) => {
    if (isController) {
      return <TrackerEditButton itemLabel={row.item.description} missing={missing} onClick={() => setEditingRow(row)} />;
    }
    if (!row.item.subcontNotes) return null;
    return (
      <button
        type="button"
        className="btn btn-secondary btn-sm"
        onClick={() => setViewingNotesRow(row)}
        aria-label={`Lihat catatan untuk ${row.item.description}`}
      >
        Catatan
      </button>
    );
  };

  const renderEmptyCell = () => <span className="tracker-cell-empty">—</span>;

  const renderTable = (rows: SubcontRow[]) => {
    const isAllSelected = rows.length > 0 && rows.every((r) => selectedItemIds.has(r.item.id));

    return (
      <div className="table-scroll">
        <table className={`control-table ${!isController ? "table-viewer" : ""}`}>
          <thead>
            <tr>
              {isController && (
                <th className="th-tracker-checkbox">
                  <input
                    type="checkbox"
                    checked={isAllSelected}
                    onChange={() => toggleSelectAll(rows)}
                    style={{ cursor: "pointer" }}
                    aria-label="Pilih semua part"
                  />
                </th>
              )}
              <th className="th-tracker-jo">JO</th>
              <th className="th-tracker-item">Item</th>
              <th style={{ minWidth: 50, textAlign: "center" }}>Qty</th>
              <th style={{ minWidth: 120 }}>Supplier</th>
              <th style={{ minWidth: 90, textAlign: "center" }}>Proses</th>
              <th style={{ minWidth: 90, textAlign: "center" }}>Delivery</th>
              <th className="col-date" style={{ minWidth: 120, textAlign: "center" }}>Target Arrival</th>
              <th style={{ minWidth: 125, textAlign: "center" }}>Status</th>
              <th style={{ width: 96, textAlign: "center" }}>
                <span className="sr-only">Aksi</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const notif = getNotification(row.item.arrivalTargetDate, row.item.subcontStatus);
              const isDone = row.item.subcontStatus === "Done";
              const isSelected = selectedItemIds.has(row.item.id);
              const missing = getMissingSubcontFields(row.item);

              return (
                <tr
                  key={row.item.id}
                  id={`subcont-item-${row.item.id}`}
                  className={`${highlightedItemId === row.item.id ? "row-highlight" : ""} ${isSelected ? "row-selected" : ""}`.trim() || undefined}
                  style={{ opacity: isDone ? 0.75 : 1 }}
                >
                  {isController && (
                    <td className="td-tracker-checkbox">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => toggleSelectRow(row.item.id)}
                        style={{ cursor: "pointer" }}
                        aria-label={`Pilih ${row.item.description}`}
                      />
                    </td>
                  )}
                  <td className="td-tracker-jo" style={{ fontSize: 13 }}>
                    {renderJoLink(row)}
                  </td>
                  <td className="td-tracker-item">
                    <div style={{ fontWeight: 600, fontSize: 13 }}>{row.item.description}</div>
                    <div style={{ fontSize: 11, color: "var(--color-text-muted)" }}>No. {row.item.no}</div>
                    {row.item.subcontNotes && (
                      <div className="tracker-cell-notes" title={row.item.subcontNotes}>
                        Catatan: {row.item.subcontNotes}
                      </div>
                    )}
                  </td>
                  <td style={{ textAlign: "center", fontSize: 12, fontWeight: 500 }}>{row.item.qty ?? 1}</td>
                  <td style={{ fontSize: 12 }}>{row.item.subcontSupplier || renderEmptyCell()}</td>
                  <td style={{ textAlign: "center", fontSize: 12, fontWeight: 500 }}>
                    {getProcessName(row) || renderEmptyCell()}
                  </td>
                  <td style={{ textAlign: "center", fontSize: 12 }}>
                    {row.item.subcontDispatchDate ? formatDisplayDate(row.item.subcontDispatchDate) : renderEmptyCell()}
                  </td>
                  <td className="col-date" style={{ textAlign: "center", fontSize: 12 }}>
                    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 3 }}>
                      <span style={{ fontWeight: 500 }}>
                        {row.item.arrivalTargetDate ? formatDisplayDate(row.item.arrivalTargetDate) : renderEmptyCell()}
                      </span>
                      {notif && (
                        <span
                          className="tracker-deadline-chip"
                          style={{
                            marginLeft: 0,
                            color: notif.color,
                            background: `color-mix(in srgb, ${notif.color} 12%, transparent)`,
                          }}
                        >
                          {notif.text}
                        </span>
                      )}
                    </div>
                  </td>
                  <td style={{ textAlign: "center", minWidth: 125 }}>{renderStatus(row)}</td>
                  <td style={{ textAlign: "center" }}>{renderRowAction(row, missing)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  };

  const renderCards = (rows: SubcontRow[]) => {
    const isAllSelected = rows.length > 0 && rows.every((r) => selectedItemIds.has(r.item.id));

    return (
      <div className="tracker-card-list">
        {isController && (
          <label className="tracker-card-selectall">
            <input type="checkbox" checked={isAllSelected} onChange={() => toggleSelectAll(rows)} />
            Pilih semua ({rows.length})
          </label>
        )}
        {rows.map((row) => {
          const notif = getNotification(row.item.arrivalTargetDate, row.item.subcontStatus);
          const missing = getMissingSubcontFields(row.item);

          return (
            <TrackerCard
              key={row.item.id}
              id={`subcont-item-${row.item.id}`}
              title={row.item.description}
              jo={renderJoLink(row)}
              meta={`No. ${row.item.no} · Qty ${row.item.qty ?? 1}`}
              fields={[
                { label: "Supplier", value: row.item.subcontSupplier },
                { label: "Proses", value: getProcessName(row) },
                { label: "Delivery", value: row.item.subcontDispatchDate ? formatDisplayDate(row.item.subcontDispatchDate) : "" },
              ]}
              target={row.item.arrivalTargetDate ? formatDisplayDate(row.item.arrivalTargetDate) : ""}
              deadline={notif ? { text: notif.text, color: notif.color } : null}
              notes={row.item.subcontNotes}
              missing={isController ? missing : []}
              status={renderStatus(row)}
              action={renderRowAction(row, missing)}
              highlighted={highlightedItemId === row.item.id}
              dimmed={row.item.subcontStatus === "Done"}
              selected={selectedItemIds.has(row.item.id)}
              onToggleSelect={isController ? () => toggleSelectRow(row.item.id) : undefined}
            />
          );
        })}
      </div>
    );
  };

  const renderRows = (rows: SubcontRow[]) => (isMobile ? renderCards(rows) : renderTable(rows));

  // Grouping builders
  const renderGroupedContent = () => {
    if (sortedRows.length === 0 && loadError && projects.length === 0) {
      return <EmptyState title={LOAD_FAILED_TITLE} description={LOAD_FAILED_DESCRIPTION} />;
    }

    if (sortedRows.length === 0) {
      return (
        <EmptyState
          title={searchQuery ? "Tidak ada item yang cocok" : "Belum ada item subcont"}
          description={searchQuery ? "Coba kata kunci lain." : "Ubah status proses part jadi \u201cIn Progress SC\u201d supaya muncul di sini."}
        />
      );
    }

    if (groupMode === "none") {
      return renderRows(sortedRows);
    }

    if (groupMode === "jo") {
      const joGroups: { [joId: string]: { jo: JO; project: Project; rows: SubcontRow[] } } = {};
      for (const row of sortedRows) {
        if (!joGroups[row.jo.id]) {
          joGroups[row.jo.id] = { jo: row.jo, project: row.project, rows: [] };
        }
        joGroups[row.jo.id].rows.push(row);
      }

      return (
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          {Object.values(joGroups).map((grp) => (
            <div key={grp.jo.id} style={{ display: "flex", flexDirection: "column" }}>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  padding: "8px 12px",
                  backgroundColor: "var(--color-bg-wash)",
                  border: "1px solid var(--color-border)",
                  borderRadius: "var(--radius-md) var(--radius-md) 0 0",
                  borderBottom: "none",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <span style={{ fontWeight: 700, fontSize: 13, color: grp.project.isSystem ? "var(--color-text-muted)" : "var(--color-accent)" }}>
                    {grp.project.isSystem ? UNASSIGNED_JO_LABEL : grp.jo.joNumber}
                  </span>
                  {!grp.project.isSystem && (
                    <span style={{ fontSize: 12, color: "var(--color-text-secondary)" }}>
                      {grp.project.name} &bull; {grp.jo.product}
                    </span>
                  )}
                </div>
                <span style={{ fontSize: 11, color: "var(--color-text-muted)" }}>{grp.rows.length} part</span>
              </div>
              {renderRows(grp.rows)}
            </div>
          ))}
        </div>
      );
    }

    if (groupMode === "supplier") {
      const supplierGroups: { [sup: string]: SubcontRow[] } = {};
      for (const row of sortedRows) {
        const key = row.item.subcontSupplier?.trim() || "Tanpa Supplier";
        if (!supplierGroups[key]) {
          supplierGroups[key] = [];
        }
        supplierGroups[key].push(row);
      }

      return (
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          {Object.entries(supplierGroups).map(([supplierName, rows]) => (
            <div key={supplierName} style={{ display: "flex", flexDirection: "column" }}>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  padding: "8px 12px",
                  backgroundColor: "var(--color-bg-wash)",
                  border: "1px solid var(--color-border)",
                  borderRadius: "var(--radius-md) var(--radius-md) 0 0",
                  borderBottom: "none",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <span style={{ fontWeight: 700, fontSize: 13, color: "var(--color-text)" }}>{supplierName}</span>
                </div>
                <span style={{ fontSize: 11, color: "var(--color-text-muted)" }}>{rows.length} part</span>
              </div>
              {renderRows(rows)}
            </div>
          ))}
        </div>
      );
    }
    return null;
  };

  if (isHydrated === false) {
    return (
      <AppShell breadcrumbs={[{ label: "Subcont Tracker" }]}>
        <TrackerTableSkeleton title="Subcont Tracker" />
      </AppShell>
    );
  }

  return (
    <AppShell breadcrumbs={[{ label: "Subcont Tracker" }]}>
      {/* Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16, flexWrap: "wrap", gap: 12 }}>
        <div>
          <h1>Subcont Tracker</h1>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <Link href="/subcont/done" className="btn btn-secondary">
            Riwayat ({doneCount})
          </Link>
          {isController && (
            <button type="button" className="btn btn-primary" onClick={() => setIsAddOpen(true)}>
              + Tambah Item
            </button>
          )}
        </div>
      </div>

      {/* KPI Cards (Clean, Engineering Utilitarian) */}
      <div className="kpi-grid">
        <div className="card-static" style={{ padding: "10px 14px", display: "flex", flexDirection: "column", gap: 3 }}>
          <div style={{ fontSize: 10, fontWeight: 600, color: "var(--color-text-secondary)", textTransform: "uppercase", letterSpacing: "0.04em" }}>
            Aktif di Subcont
          </div>
          <div style={{ fontSize: 22, fontWeight: 700, fontFamily: "var(--font-mono)", color: "var(--color-text)" }}>
            {totalActive}
          </div>
          <div style={{ fontSize: 11, color: "var(--color-text-muted)" }}>
            Part sedang diproses luar
          </div>
        </div>

        <div className="card-static" style={{ padding: "10px 14px", display: "flex", flexDirection: "column", gap: 3 }}>
          <div style={{ fontSize: 10, fontWeight: 600, color: "var(--color-status-in-progress)", textTransform: "uppercase", letterSpacing: "0.04em" }}>
            Mendekati Deadline
          </div>
          <div style={{ fontSize: 22, fontWeight: 700, fontFamily: "var(--font-mono)", color: "var(--color-status-in-progress)" }}>
            {totalUrgent}
          </div>
          <div style={{ fontSize: 11, color: "var(--color-text-muted)" }}>
            H-3 sampai Hari H
          </div>
        </div>

        <div className="card-static" style={{ padding: "10px 14px", display: "flex", flexDirection: "column", gap: 3 }}>
          <div style={{ fontSize: 10, fontWeight: 600, color: "var(--color-status-problem)", textTransform: "uppercase", letterSpacing: "0.04em" }}>
            Overdue
          </div>
          <div style={{ fontSize: 22, fontWeight: 700, fontFamily: "var(--font-mono)", color: "var(--color-status-problem)" }}>
            {totalOverdue}
          </div>
          <div style={{ fontSize: 11, color: "var(--color-text-muted)" }}>
            Melewati target kedatangan
          </div>
        </div>
      </div>

      {/* Toolbar: Grouping, Sorting, and Search */}
      <div className="tracker-toolbar">
        {/* Left: Grouping Pills */}
        <div className="tracker-toolbar-left">
          <span style={{ fontSize: 11, fontWeight: 600, color: "var(--color-text-muted)", textTransform: "uppercase", letterSpacing: "0.04em", marginRight: 4 }}>
            Grup:
          </span>
          <button
            type="button"
            className={`btn btn-sm ${groupMode === "none" ? "btn-primary" : "btn-secondary"}`}
            onClick={() => setGroupMode("none")}
          >
            Semua
          </button>
          <button
            type="button"
            className={`btn btn-sm ${groupMode === "jo" ? "btn-primary" : "btn-secondary"}`}
            onClick={() => setGroupMode("jo")}
          >
            Per JO
          </button>
          <button
            type="button"
            className={`btn btn-sm ${groupMode === "supplier" ? "btn-primary" : "btn-secondary"}`}
            onClick={() => setGroupMode("supplier")}
          >
            Per Supplier
          </button>
        </div>

        {/* Right: Sort & Search */}
        <div className="tracker-toolbar-right">
          <div style={{ display: "flex", alignItems: "center", gap: 6, flex: "1 1 auto" }}>
            <span style={{ fontSize: 11, fontWeight: 600, color: "var(--color-text-muted)", textTransform: "uppercase", letterSpacing: "0.04em" }}>
              Urutkan:
            </span>
            <select
              className="select"
              style={{ fontSize: 12, padding: "4px 24px 4px 8px", width: "auto", minWidth: 140, flex: "1 1 auto" }}
              value={sortMode}
              onChange={(e) => setSortMode(e.target.value as SortMode)}
            >
              <option value="newest">Terbaru Diinput</option>
              <option value="oldest">Terlama Diinput</option>
              <option value="deadline">Target Arrival Terdekat</option>
            </select>
          </div>

          <input
            className="input"
            placeholder="Cari..."
            aria-label="Cari item subcont"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            style={{ width: 170, fontSize: 12, padding: "4px 8px" }}
          />
        </div>
      </div>

      {/* Content */}
      {renderGroupedContent()}

      {/* Read-only notes dialog (viewers) */}
      <Dialog
        open={!!viewingNotesRow}
        onClose={() => setViewingNotesRow(null)}
        title="Catatan Subcont"
        footer={
          <button className="btn btn-secondary" onClick={() => setViewingNotesRow(null)}>
            Tutup
          </button>
        }
      >
        {viewingNotesRow && (
          <>
            <p style={{ fontSize: 12, color: "var(--color-text-muted)", marginBottom: 8 }}>
              {viewingNotesRow.item.description} · JO {viewingNotesRow.jo.joNumber}
            </p>
            <div
              style={{
                padding: "10px 14px",
                background: "var(--color-bg-wash)",
                border: "1px solid var(--color-border)",
                borderRadius: "var(--radius-md)",
                fontSize: 13,
                whiteSpace: "pre-wrap",
                minHeight: 60,
              }}
            >
              {viewingNotesRow.item.subcontNotes}
            </div>
          </>
        )}
      </Dialog>

      {editingRow && (
        <TrackerEditDialog
          variant="subcont"
          context={`${editingRow.item.description} · ${editingRow.project.isSystem ? UNASSIGNED_JO_LABEL : `JO ${editingRow.jo.joNumber}`}${getProcessName(editingRow) ? ` · ${getProcessName(editingRow)}` : ""}`}
          initial={{
            qty: editingRow.item.qty ?? 1,
            supplier: editingRow.item.subcontSupplier || "",
            targetArrival: editingRow.item.arrivalTargetDate || "",
            notes: editingRow.item.subcontNotes || "",
          }}
          suppliers={scSuppliers}
          onClose={() => setEditingRow(null)}
          onSave={handleSaveEdit}
        />
      )}

      {/* Floating Bulk Action Bar */}
      {isController && selectedItemIds.size > 0 && (
        <div className="bulk-action-bar">
          <div className="bulk-action-bar-count">
            <span className="bulk-action-bar-badge">{selectedItemIds.size}</span>
            <span className="bulk-action-bar-label">Item Terpilih</span>
          </div>

          <div className="bulk-action-bar-divider" />

          <div className="bulk-action-bar-buttons">
            <button
              type="button"
              className="btn btn-secondary btn-sm bulk-action-btn"
              onClick={() => setIsBulkStatusOpen(true)}
            >
              Ubah Status
            </button>
          </div>

          <button
            type="button"
            className="bulk-action-bar-cancel"
            onClick={() => setSelectedItemIds(new Set())}
            title="Batal pilih semua"
          >
            ✕ Batal
          </button>
        </div>
      )}

      {/* Bulk Status Dialog */}
      <Dialog
        open={isBulkStatusOpen}
        onClose={() => {
          setIsBulkStatusOpen(false);
          setBulkProblemNotes("");
        }}
        title={`Ubah Status (${selectedItemIds.size} Item)`}
        footer={
          <>
            <button
              className="btn btn-secondary"
              onClick={() => {
                setIsBulkStatusOpen(false);
                setBulkProblemNotes("");
              }}
            >
              Batal
            </button>
            <button
              className="btn btn-primary"
              disabled={bulkStatus === "Problem" && !bulkProblemNotes.trim()}
              onClick={() => {
                const selectedRows = rawSubcontRows.filter((r) => selectedItemIds.has(r.item.id));
                for (const row of selectedRows) {
                  dispatch({
                    type: "UPDATE_ITEM_SUBCONT",
                    projectId: row.project.id,
                    joId: row.jo.id,
                    categoryId: row.category.id,
                    itemId: row.item.id,
                    isSubcont: true,
                    subcontStatus: bulkStatus,
                    subcontNotes: bulkStatus === "Problem" ? bulkProblemNotes.trim() : (row.item.subcontNotes || ""),
                  });
                }
                setIsBulkStatusOpen(false);
                setSelectedItemIds(new Set());
                setBulkProblemNotes("");
              }}
            >
              Simpan Status
            </button>
          </>
        }
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div>
            <label className="label">Pilih Status Baru</label>
            <select
              className="select"
              value={bulkStatus}
              onChange={(e) => setBulkStatus(e.target.value as "In Progress" | "Done" | "Problem")}
              style={{ width: "100%" }}
            >
              <option value="In Progress">In Progress</option>
              <option value="Done">Done</option>
              <option value="Problem">Problem</option>
            </select>
          </div>

          {bulkStatus === "Problem" && (
            <div>
              <label className="label">
                Catatan Problem <span style={{ color: "var(--color-status-problem)" }}>*</span>
              </label>
              <textarea
                className="input"
                rows={3}
                placeholder="Jelaskan kendala/masalah..."
                value={bulkProblemNotes}
                onChange={(e) => setBulkProblemNotes(e.target.value)}
                autoFocus
              />
            </div>
          )}
        </div>
      </Dialog>

      <TrackerAddItemDialog
        open={isAddOpen}
        onClose={() => setIsAddOpen(false)}
        tracker="subcont"
      />
    </AppShell>
  );
}

export default function SubcontTrackingPage() {
  return (
    <Suspense
      fallback={
        <AppShell breadcrumbs={[{ label: "Subcont Tracker" }]}>
          <TrackerTableSkeleton title="Subcont Tracker" />
        </AppShell>
      }
    >
      <SubcontTrackingContent />
    </Suspense>
  );
}

