"use client";

import React, { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { Dialog } from "@/components/dialog";
import { EmptyState } from "@/components/empty-state";
import { StatusSelect } from "@/components/status-select";
import { TrackerTableSkeleton } from "@/components/skeleton-loader";
import { useAppDispatch, useAppState } from "@/lib/store";
import { formatDisplayDate } from "@/lib/format";
import { LOAD_FAILED_TITLE, LOAD_FAILED_DESCRIPTION } from "@/lib/projects-reload";
import { useAuth } from "@/lib/auth";
import { PO_SUPPLIERS, type ControlStatus, type PoTracking } from "@/lib/types";
import { api } from "@/lib/api-client";
import { PoAddItemDialog } from "@/components/po-add-item-dialog";
import { TrackerCard, TrackerEditButton } from "@/components/tracker-card";
import { TrackerEditDialog, type TrackerEditValues } from "@/components/tracker-edit-dialog";
import { useIsMobile } from "@/lib/use-is-mobile";
import { KpiFilterCards, KpiFilterNotice, type DeadlineFilter } from "@/components/kpi-filter-cards";
import { UNASSIGNED_JO_LABEL } from "@/lib/tracker-items";
import {
  collectPoTrackingRows,
  filterPoTrackingRows,
  getMissingPoFields,
  getPoDeadlineBucket,
  getPoTrackingDeadline,
  isPoRowArchived,
  poRowKey,
  sortPoTrackingRows,
  type PoTrackingRow,
  type PoTrackingSortMode,
} from "@/lib/po-tracking";

type GroupMode = "none" | "jo" | "supplier";

const PO_STATUS_CHOICES: ControlStatus[] = [
  "In Progress",
  "Done",
  "Problem",
];


function deadlineColor(state: "overdue" | "today" | "soon") {
  if (state === "overdue") return "var(--color-status-problem)";
  if (state === "today") return "var(--color-status-problem)";
  return "var(--color-status-in-progress)";
}

function PoTrackerContent() {
  const { projects, isHydrated, loadError } = useAppState();
  const dispatch = useAppDispatch();
  const { isController } = useAuth();
  const searchParams = useSearchParams();
  const targetItemId = searchParams.get("item");
  const initialSearch = searchParams.get("search") || searchParams.get("q") || "";

  const [searchQuery, setSearchQuery] = useState(initialSearch);
  const [groupMode, setGroupMode] = useState<GroupMode>("none");
  const [deadlineFilter, setDeadlineFilter] = useState<DeadlineFilter>("all");
  const [sortMode, setSortMode] = useState<PoTrackingSortMode>("newest");
  const [editingRow, setEditingRow] = useState<PoTrackingRow | null>(null);
  const [viewingNotesRow, setViewingNotesRow] = useState<PoTrackingRow | null>(null);
  const isMobile = useIsMobile();
  const [poSuppliers, setPoSuppliers] = useState<string[]>(Array.from(PO_SUPPLIERS));

  useEffect(() => {
    let isMounted = true;
    api.getPartners("supplier_po", "active")
      .then((data) => {
        if (isMounted && data.length > 0) {
          setPoSuppliers(data.map((p) => p.name));
        }
      })
      .catch(() => {});
    return () => {
      isMounted = false;
    };
  }, []);

  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());
  const [isBulkStatusOpen, setIsBulkStatusOpen] = useState(false);
  const [bulkStatus, setBulkStatus] = useState<ControlStatus>("Done");
  const [bulkProblemNotes, setBulkProblemNotes] = useState("");

  const [isAddOpen, setIsAddOpen] = useState(false);
  const [recentlyDone, setRecentlyDone] = useState<Record<string, number>>({});
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 10000);
    return () => clearInterval(t);
  }, []);

  const toggleSelectRow = (row: PoTrackingRow) => {
    const key = poRowKey(row);
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const toggleSelectAll = (tableRows: PoTrackingRow[]) => {
    const tableKeys = tableRows.map(poRowKey);
    const allSelected = tableKeys.length > 0 && tableKeys.every((k) => selectedKeys.has(k));
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (allSelected) {
        tableKeys.forEach((k) => next.delete(k));
      } else {
        tableKeys.forEach((k) => next.add(k));
      }
      return next;
    });
  };

  useEffect(() => {
    if (!targetItemId) return;
    const timer = window.setTimeout(() => {
      document
        .getElementById(`po-item-${targetItemId}`)
        ?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 150);
    return () => window.clearTimeout(timer);
  }, [targetItemId]);

  const rows = useMemo(() => collectPoTrackingRows(projects), [projects]);
  const activeRows = useMemo(
    () => rows.filter((r) => !isPoRowArchived(r, recentlyDone, now)),
    [rows, recentlyDone, now]
  );
  const visibleRows = useMemo(() => {
    const searched = filterPoTrackingRows(activeRows, searchQuery);
    const sliced =
      deadlineFilter === "all" ? searched : searched.filter((r) => getPoDeadlineBucket(r) === deadlineFilter);
    return sortPoTrackingRows(sliced, sortMode);
  }, [activeRows, searchQuery, sortMode, deadlineFilter]);

  // Selection is cleared on a filter change so a bulk action never reaches rows the user can no longer see.
  const changeDeadlineFilter = (filter: DeadlineFilter) => {
    setDeadlineFilter(filter);
    setSelectedKeys(new Set());
  };
  const doneCount = useMemo(() => rows.filter((r) => r.status === "Done").length, [rows]);

  const stats = useMemo(() => {
    let active = 0;
    let urgent = 0;
    let overdue = 0;
    let done = 0;

    for (const row of rows) {
      if (row.status === "Done") {
        done++;
        continue;
      }

      active++;
      const bucket = getPoDeadlineBucket(row);
      if (bucket === "overdue") overdue++;
      if (bucket === "urgent") urgent++;
    }

    return { active, urgent, overdue, done };
  }, [rows]);

  const kpiCards = [
    { filter: "all" as const, label: "PO Aktif", shortLabel: "Aktif", value: stats.active, hint: "PO Mtl dan PO belum selesai" },
    { filter: "urgent" as const, label: "Mendekati Arrival", shortLabel: "Mendekati", value: stats.urgent, hint: "H-3 sampai Hari H" },
    { filter: "overdue" as const, label: "Overdue", shortLabel: "Overdue", value: stats.overdue, hint: "Melewati target kedatangan" },
  ];
  const activeKpiLabel = kpiCards.find((c) => c.filter === deadlineFilter)?.label ?? "";

  const updateRow = (
    row: PoTrackingRow,
    trackingUpdates: PoTracking,
    options: { status?: ControlStatus; problemNotes?: string; qty?: number } = {}
  ) => {
    if (options.status === "Done") {
      setRecentlyDone((prev) => ({ ...prev, [poRowKey(row)]: Date.now() }));
    } else if (options.status !== undefined) {
      setRecentlyDone((prev) => {
        const next = { ...prev };
        delete next[poRowKey(row)];
        return next;
      });
    }

    const isProblem = options.status === "Problem";
    const problemNotes = options.problemNotes?.trim() || "";
    const resolvedNotes =
      isProblem && problemNotes
        ? problemNotes
        : trackingUpdates.notes !== undefined
        ? trackingUpdates.notes
        : row.notes;

    dispatch({
      type: "UPDATE_PO_TRACKING",
      projectId: row.project.id,
      joId: row.jo.id,
      categoryId: row.category.id,
      itemId: row.item.id,
      process: row.process,
      status: options.status,
      problemNotes: isProblem ? problemNotes : options.problemNotes,
      qty: options.qty,
      tracking: {
        supplier: row.supplier,
        poNo: row.poNo,
        poDate: row.poDate,
        targetArrival: row.targetArrival,
        ...trackingUpdates,
        notes: resolvedNotes,
      },
    });
  };

  const handleSaveEdit = (values: TrackerEditValues) => {
    if (!editingRow) return;
    const row = editingRow;
    const currentQty = row.item.qty ?? 1;
    updateRow(
      row,
      {
        supplier: values.supplier,
        poNo: values.poNo ?? "",
        poDate: values.poDate ?? "",
        targetArrival: values.targetArrival,
        notes: values.notes,
      },
      { qty: values.qty !== currentQty ? values.qty : undefined }
    );
    setEditingRow(null);
  };

  const renderJoLink = (row: PoTrackingRow) =>
    row.project.isSystem ? (
      <span style={{ color: "var(--color-text-muted)" }}>{UNASSIGNED_JO_LABEL}</span>
    ) : (
      <Link
        href={`/projects/${row.project.id}/jos/${row.jo.id}?item=${row.item.id}#item-${row.item.id}`}
        style={{ color: "var(--color-accent)", textDecoration: "none", fontWeight: 600 }}
      >
        {row.jo.joNumber}
      </Link>
    );

  const renderStatus = (row: PoTrackingRow) => (
    <StatusSelect
      value={row.status}
      notes={row.arrivalControl?.notes || row.control.notes}
      process={row.process}
      allowedStatuses={PO_STATUS_CHOICES}
      onChange={(status, problemNotes) => updateRow(row, {}, { status, problemNotes })}
    />
  );

  const renderRowAction = (row: PoTrackingRow, missing: string[]) => {
    if (isController) {
      return <TrackerEditButton itemLabel={row.item.description} missing={missing} onClick={() => setEditingRow(row)} />;
    }
    if (!row.notes) return null;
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

  const renderTable = (tableRows: PoTrackingRow[]) => {
    const isAllSelected = tableRows.length > 0 && tableRows.every((r) => selectedKeys.has(poRowKey(r)));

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
                    onChange={() => toggleSelectAll(tableRows)}
                    style={{ cursor: "pointer" }}
                    aria-label="Pilih semua part"
                  />
                </th>
              )}
              <th className="th-tracker-jo">JO</th>
              <th className="th-tracker-item">Item</th>
              <th style={{ minWidth: 50, textAlign: "center" }}>Qty</th>
              <th style={{ minWidth: 120 }}>Supplier</th>
              <th style={{ minWidth: 140 }}>No. PO</th>
              <th className="col-date" style={{ minWidth: 90, textAlign: "center" }}>Tgl PO</th>
              <th className="col-date" style={{ minWidth: 120, textAlign: "center" }}>Target Arrival</th>
              <th style={{ minWidth: 130, textAlign: "center" }}>Status</th>
              <th style={{ width: 96, textAlign: "center" }}>
                <span className="sr-only">Aksi</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {tableRows.map((row) => {
              const deadline = getPoTrackingDeadline(row.targetArrival, row.arrivalStatus);
              const warningColor = deadline ? deadlineColor(deadline.state) : "";
              const isSelected = selectedKeys.has(poRowKey(row));
              const missing = getMissingPoFields(row);

              return (
                <tr
                  key={`${row.item.id}-${row.process}`}
                  id={`po-item-${row.item.id}`}
                  className={`${targetItemId === row.item.id ? "row-highlight" : ""} ${isSelected ? "row-selected" : ""}`.trim() || undefined}
                >
                  {isController && (
                    <td className="td-tracker-checkbox">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => toggleSelectRow(row)}
                        style={{ cursor: "pointer" }}
                        aria-label={`Pilih ${row.item.description}`}
                      />
                    </td>
                  )}
                  <td className="td-tracker-jo" style={{ fontSize: 13 }}>
                    {renderJoLink(row)}
                  </td>
                  <td className="td-tracker-item">
                    <div style={{ display: "flex", flexDirection: "column" }}>
                      <span style={{ fontWeight: 600, fontSize: 13 }}>{row.item.description}</span>
                      <span style={{ fontSize: 11, color: "var(--color-text-muted)" }}>
                        No. {row.item.no} · {row.trackerLabel}
                      </span>
                      {row.notes && (
                        <span className="tracker-cell-notes" title={row.notes}>
                          Catatan: {row.notes}
                        </span>
                      )}
                    </div>
                  </td>
                  <td style={{ textAlign: "center", fontSize: 12, fontWeight: 500 }}>{row.item.qty ?? 1}</td>
                  <td style={{ fontSize: 12 }}>{row.supplier || renderEmptyCell()}</td>
                  <td style={{ fontSize: 12, fontWeight: 500 }}>{row.poNo || renderEmptyCell()}</td>
                  <td className="col-date" style={{ textAlign: "center", fontSize: 12 }}>
                    {row.poDate ? formatDisplayDate(row.poDate) : renderEmptyCell()}
                  </td>
                  <td className="col-date" style={{ textAlign: "center", fontSize: 12 }}>
                    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 3 }}>
                      <span style={{ fontWeight: 500 }}>
                        {row.targetArrival ? formatDisplayDate(row.targetArrival) : renderEmptyCell()}
                      </span>
                      {deadline && (
                        <span
                          className="tracker-deadline-chip"
                          style={{
                            marginLeft: 0,
                            color: warningColor,
                            background: `color-mix(in srgb, ${warningColor} 12%, transparent)`,
                          }}
                        >
                          {deadline.text}
                        </span>
                      )}
                    </div>
                  </td>
                  <td style={{ textAlign: "center", minWidth: 130 }}>{renderStatus(row)}</td>
                  <td style={{ textAlign: "center" }}>{renderRowAction(row, missing)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  };

  const renderCards = (tableRows: PoTrackingRow[]) => {
    const isAllSelected = tableRows.length > 0 && tableRows.every((r) => selectedKeys.has(poRowKey(r)));

    return (
      <div className="tracker-card-list">
        {isController && (
          <label className="tracker-card-selectall">
            <input type="checkbox" checked={isAllSelected} onChange={() => toggleSelectAll(tableRows)} />
            Pilih semua ({tableRows.length})
          </label>
        )}
        {tableRows.map((row) => {
          const deadline = getPoTrackingDeadline(row.targetArrival, row.arrivalStatus);
          const missing = getMissingPoFields(row);

          return (
            <TrackerCard
              key={`${row.item.id}-${row.process}`}
              id={`po-item-${row.item.id}`}
              title={row.item.description}
              jo={renderJoLink(row)}
              meta={`No. ${row.item.no} · ${row.trackerLabel} · Qty ${row.item.qty ?? 1}`}
              fields={[
                { label: "Supplier", value: row.supplier },
                { label: "No. PO", value: row.poNo },
                { label: "Tgl PO", value: row.poDate ? formatDisplayDate(row.poDate) : "" },
              ]}
              target={row.targetArrival ? formatDisplayDate(row.targetArrival) : ""}
              deadline={deadline ? { text: deadline.text, color: deadlineColor(deadline.state) } : null}
              notes={row.notes}
              missing={isController ? missing : []}
              status={renderStatus(row)}
              action={renderRowAction(row, missing)}
              highlighted={targetItemId === row.item.id}
              selected={selectedKeys.has(poRowKey(row))}
              onToggleSelect={isController ? () => toggleSelectRow(row) : undefined}
            />
          );
        })}
      </div>
    );
  };

  const renderRows = (tableRows: PoTrackingRow[]) => (isMobile ? renderCards(tableRows) : renderTable(tableRows));

  const renderGroupedContent = () => {
    if (visibleRows.length === 0 && loadError && projects.length === 0) {
      return <EmptyState title={LOAD_FAILED_TITLE} description={LOAD_FAILED_DESCRIPTION} />;
    }

    if (visibleRows.length === 0 && deadlineFilter !== "all") {
      return (
        <EmptyState
          title={`Tidak ada PO ${activeKpiLabel.toLowerCase()}`}
          description={searchQuery ? "Tidak ada yang cocok dengan pencarian dan filter ini." : undefined}
          action={
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => changeDeadlineFilter("all")}>
              Hapus filter
            </button>
          }
        />
      );
    }

    if (visibleRows.length === 0) {
      return (
        <EmptyState
          title={searchQuery ? "Tidak ada PO yang cocok" : "Belum ada PO aktif"}
          description={
            searchQuery
              ? "Coba kata kunci lain."
              : "Belum ada PO aktif. Item yang sudah Done ada di Riwayat."
          }
        />
      );
    }

    if (groupMode === "none") return renderRows(visibleRows);

    const groups = new Map<string, PoTrackingRow[]>();
    for (const row of visibleRows) {
      const key = groupMode === "jo" ? row.jo.joNumber : row.supplier.trim() || "Tanpa Supplier";
      groups.set(key, [...(groups.get(key) ?? []), row]);
    }

    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
        {[...groups.entries()].map(([groupName, groupRows]) => (
          <div key={groupName} style={{ display: "flex", flexDirection: "column" }}>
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
              <span style={{ fontWeight: 700, fontSize: 13, color: groupMode === "jo" ? "var(--color-accent)" : "var(--color-text)" }}>
                {groupName}
              </span>
              <span style={{ fontSize: 11, color: "var(--color-text-muted)" }}>{groupRows.length} item</span>
            </div>
            {renderRows(groupRows)}
          </div>
        ))}
      </div>
    );
  };

  if (isHydrated === false) {
    return (
      <AppShell breadcrumbs={[{ label: "PO Tracker" }]}>
        <TrackerTableSkeleton title="PO Tracker" />
      </AppShell>
    );
  }

  return (
    <AppShell breadcrumbs={[{ label: "PO Tracker" }]}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16, flexWrap: "wrap", gap: 12 }}>
        <div>
          <h1>PO Tracker</h1>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <Link href="/po-tracker/done" className="btn btn-secondary">
            Riwayat ({doneCount})
          </Link>
          {isController && (
            <button type="button" className="btn btn-primary" onClick={() => setIsAddOpen(true)}>
              + Tambah Item
            </button>
          )}
        </div>
      </div>

      <KpiFilterCards
        active={deadlineFilter}
        onChange={changeDeadlineFilter}
        cards={kpiCards}
      />

      {deadlineFilter !== "all" && (
        <KpiFilterNotice
          label={activeKpiLabel}
          shown={visibleRows.length}
          onClear={() => changeDeadlineFilter("all")}
        />
      )}

      <div className="tracker-toolbar">
        <div className="tracker-toolbar-left">
          <span style={{ fontSize: 11, fontWeight: 600, color: "var(--color-text-muted)", textTransform: "uppercase", letterSpacing: "0.04em", marginRight: 4 }}>
            Grup:
          </span>
          <button type="button" className={`btn btn-sm ${groupMode === "none" ? "btn-primary" : "btn-secondary"}`} onClick={() => setGroupMode("none")}>
            Semua
          </button>
          <button type="button" className={`btn btn-sm ${groupMode === "jo" ? "btn-primary" : "btn-secondary"}`} onClick={() => setGroupMode("jo")}>
            Per JO
          </button>
          <button type="button" className={`btn btn-sm ${groupMode === "supplier" ? "btn-primary" : "btn-secondary"}`} onClick={() => setGroupMode("supplier")}>
            Per Supplier
          </button>
        </div>

        <div className="tracker-toolbar-right">
          <div style={{ display: "flex", alignItems: "center", gap: 6, flex: "1 1 auto" }}>
            <span style={{ fontSize: 11, fontWeight: 600, color: "var(--color-text-muted)", textTransform: "uppercase", letterSpacing: "0.04em" }}>
              Urutkan:
            </span>
            <select
              className="select"
              style={{ fontSize: 12, padding: "4px 24px 4px 8px", width: "auto", minWidth: 140, flex: "1 1 auto" }}
              value={sortMode}
              onChange={(event) => setSortMode(event.target.value as PoTrackingSortMode)}
              aria-label="Urutkan baris PO"
            >
              <option value="newest">Terbaru Diinput</option>
              <option value="oldest">Terlama Diinput</option>
              <option value="deadline">Target Arrival Terdekat</option>
            </select>
          </div>

          <input
            className="input"
            placeholder="Cari..."
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            style={{ width: 170, fontSize: 12, padding: "4px 8px" }}
            aria-label="Cari baris PO"
          />
        </div>
      </div>

      {renderGroupedContent()}



      {/* Read-only notes dialog (viewers) */}
      <Dialog
        open={!!viewingNotesRow}
        onClose={() => setViewingNotesRow(null)}
        title="Catatan PO"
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
              {viewingNotesRow.notes}
            </div>
          </>
        )}
      </Dialog>

      {editingRow && (
        <TrackerEditDialog
          variant="po"
          context={`${editingRow.item.description} · ${editingRow.project.isSystem ? UNASSIGNED_JO_LABEL : `JO ${editingRow.jo.joNumber}`} · ${editingRow.trackerLabel}`}
          initial={{
            qty: editingRow.item.qty ?? 1,
            supplier: editingRow.supplier,
            poNo: editingRow.poNo,
            poDate: editingRow.poDate,
            targetArrival: editingRow.targetArrival,
            notes: editingRow.notes,
          }}
          suppliers={poSuppliers}
          onClose={() => setEditingRow(null)}
          onSave={handleSaveEdit}
        />
      )}

      {/* Floating Bulk Action Bar (Controller only) */}
      {isController && selectedKeys.size > 0 && (
        <div className="bulk-action-bar">
          <div className="bulk-action-bar-count">
            <span className="bulk-action-bar-badge">{selectedKeys.size}</span>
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
            onClick={() => setSelectedKeys(new Set())}
            title="Batal pilih semua"
          >
            ✕ Batal
          </button>
        </div>
      )}

      {/* Bulk Status Dialog */}
      <Dialog
        open={isBulkStatusOpen}
        onClose={() => setIsBulkStatusOpen(false)}
        title={`Ubah Status (${selectedKeys.size} Item)`}
        footer={
          <>
            <button
              className="btn btn-secondary"
              onClick={() => setIsBulkStatusOpen(false)}
            >
              Batal
            </button>
            <button
              className="btn btn-primary"
              disabled={bulkStatus === "Problem" && !bulkProblemNotes.trim()}
              onClick={() => {
                const selectedRows = activeRows.filter((r) => selectedKeys.has(poRowKey(r)));
                for (const row of selectedRows) {
                  updateRow(
                    row,
                    bulkStatus === "Problem" ? { notes: bulkProblemNotes.trim() } : {},
                    {
                      status: bulkStatus,
                      problemNotes: bulkStatus === "Problem" ? bulkProblemNotes.trim() : "",
                    }
                  );
                }
                setIsBulkStatusOpen(false);
                setSelectedKeys(new Set());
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
              onChange={(e) => setBulkStatus(e.target.value as ControlStatus)}
              style={{ width: "100%" }}
            >
              {PO_STATUS_CHOICES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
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
                placeholder="Jelaskan kendala / problem yang terjadi..."
                value={bulkProblemNotes}
                onChange={(e) => setBulkProblemNotes(e.target.value)}
                autoFocus
              />
            </div>
          )}
        </div>
      </Dialog>

      <PoAddItemDialog
        open={isAddOpen}
        onClose={() => setIsAddOpen(false)}
      />
    </AppShell>
  );
}

export default function PoTrackerPage() {
  return (
    <Suspense
      fallback={
        <AppShell breadcrumbs={[{ label: "PO Tracker" }]}>
          <TrackerTableSkeleton title="PO Tracker" />
        </AppShell>
      }
    >
      <PoTrackerContent />
    </Suspense>
  );
}
