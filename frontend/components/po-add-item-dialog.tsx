"use client";

import React, { useState, useMemo, useCallback, useEffect } from "react";
import { Dialog } from "@/components/dialog";
import { JoPicker } from "@/components/jo-picker";
import { MaterialSelect } from "@/components/material-select";
import { useAppState, useAppDispatch } from "@/lib/store";
import { visibleProjects } from "@/lib/tracker-items";
import { api } from "@/lib/api-client";
import { PO_SUPPLIERS } from "@/lib/types";

export interface PoItemRow {
  id: string;
  no: string;
  poNo: string;
  description: string;
  dimension: string;
  material: string;
  qty: number;
}

function emptyRow(index: number): PoItemRow {
  return {
    id: `row-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
    no: String(index),
    poNo: "",
    description: "",
    dimension: "",
    material: "",
    qty: 1,
  };
}

export interface PoAddItemDialogProps {
  open: boolean;
  onClose: () => void;
}

export function PoAddItemDialog({ open, onClose }: PoAddItemDialogProps) {
  const { projects } = useAppState();
  const dispatch = useAppDispatch();

  const [joId, setJoId] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [supplier, setSupplier] = useState("");
  const [poDate, setPoDate] = useState(() => new Date().toISOString().substring(0, 10));
  const [targetArrival, setTargetArrival] = useState("");
  const [rows, setRows] = useState<PoItemRow[]>([emptyRow(1)]);
  const [poSuppliers, setPoSuppliers] = useState<string[]>(Array.from(PO_SUPPLIERS));

  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const visible = useMemo(() => visibleProjects(projects), [projects]);

  const selectedJo = useMemo(() => {
    if (!joId) return null;
    for (const p of visible) {
      const j = p.jos.find((jo) => jo.id === joId);
      if (j) return j;
    }
    return null;
  }, [visible, joId]);

  const categories = useMemo(() => selectedJo?.categories ?? [], [selectedJo]);

  // Load active PO suppliers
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

  const reset = useCallback(() => {
    setJoId("");
    setCategoryId("");
    setSupplier("");
    setPoDate(new Date().toISOString().substring(0, 10));
    setTargetArrival("");
    setRows([emptyRow(1)]);
    setError("");
    setSubmitting(false);
  }, []);

  const handleClose = () => {
    reset();
    onClose();
  };

  const handleJoChange = (newJoId: string) => {
    setJoId(newJoId);
    setError("");
    if (newJoId) {
      let firstCatId = "";
      for (const p of visible) {
        const j = p.jos.find((jo) => jo.id === newJoId);
        if (j && j.categories.length > 0) {
          firstCatId = j.categories[0].id;
          break;
        }
      }
      setCategoryId(firstCatId);
    } else {
      setCategoryId("");
    }
  };

  const updateRow = (index: number, field: keyof PoItemRow, value: any) => {
    setRows((prev) =>
      prev.map((r, i) => (i === index ? { ...r, [field]: value } : r))
    );
    if (field === "description" && error) {
      setError("");
    }
  };

  const addRow = () => {
    setRows((prev) => {
      const lastNo = Number.parseInt(prev[prev.length - 1]?.no || "0", 10);
      const nextNo = Number.isNaN(lastNo) ? prev.length + 1 : lastNo + 1;
      const lastPoNo = prev[prev.length - 1]?.poNo || "";
      return [
        ...prev,
        {
          ...emptyRow(nextNo),
          poNo: lastPoNo, // convenient carry-over from previous row if present
        },
      ];
    });
  };

  const removeRow = (index: number) => {
    if (rows.length <= 1) return;
    setRows((prev) => prev.filter((_, i) => i !== index));
  };

  const handleSubmit = async () => {
    if (submitting) return;

    if (joId && !categoryId) {
      setError("Pilih kategori.");
      return;
    }

    setSubmitting(true);
    setError("");

    try {
      const payload = {
        categoryId: joId ? categoryId : undefined,
        kind: joId ? undefined : ("Part" as const),
        supplier: supplier.trim() || undefined,
        poDate: poDate || undefined,
        targetArrival: targetArrival || undefined,
        items: rows.map((r) => ({
          no: r.no.trim() || "-",
          poNo: r.poNo.trim() || undefined,
          description: r.description.trim() || "-",
          dimension: r.dimension.trim() || undefined,
          material: r.material.trim() || undefined,
          qty: Math.max(1, r.qty || 1),
        })),
      };

      const res = await api.createPoTrackerBatch(payload);

      dispatch({
        type: "INSERT_TRACKER_ITEMS",
        project: res.data.project,
        jo: res.data.jo,
        category: res.data.category,
        items: res.data.items,
      });

      handleClose();
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : (err as { message?: string })?.message;
      setError(message || "Gagal menambah item ke PO Tracker.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={handleClose}
      title="Tambah Item ke PO Tracker"
      maxWidth={880}
      panelStyle={{ width: "min(880px, 96vw)", maxHeight: "90vh", display: "flex", flexDirection: "column" }}
      footer={
        <>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={handleClose}
            disabled={submitting}
          >
            Batal
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={handleSubmit}
            disabled={submitting}
          >
            {submitting ? "Menyimpan..." : "Tambah Item"}
          </button>
        </>
      }
    >
      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        {/* Error message */}
        {error && (
          <div
            style={{
              padding: "8px 12px",
              backgroundColor: "rgba(239, 68, 68, 0.08)",
              border: "1px solid rgba(239, 68, 68, 0.25)",
              borderRadius: "var(--radius-md)",
              fontSize: 12,
              color: "var(--color-danger, #dc2626)",
            }}
          >
            {error}
          </div>
        )}

        {/* Header Form */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
            gap: 10,
            padding: "12px",
            backgroundColor: "var(--color-bg-secondary, rgba(0,0,0,0.02))",
            borderRadius: "var(--radius-md)",
            border: "1px solid var(--color-border-subtle)",
          }}
        >
          <div>
            <label className="label">JO</label>
            <JoPicker
              projects={visible}
              value={joId}
              onChange={handleJoChange}
              disabled={submitting}
            />
          </div>

          {joId && (
            <div>
              <label className="label">Kategori *</label>
              <select
                className="select"
                aria-label="Kategori"
                value={categoryId}
                onChange={(e) => {
                  setCategoryId(e.target.value);
                  setError("");
                }}
                style={{ width: "100%" }}
                disabled={submitting}
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {`${c.label} · ${c.kind}`}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="label">Supplier</label>
            <select
              className="select"
              aria-label="Supplier"
              value={supplier}
              onChange={(e) => setSupplier(e.target.value)}
              style={{ width: "100%" }}
              disabled={submitting}
            >
              <option value="">—</option>
              {poSuppliers.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="label">PO Date</label>
            <input
              type="date"
              className="input"
              value={poDate}
              onChange={(e) => setPoDate(e.target.value)}
              disabled={submitting}
              style={{ width: "100%" }}
            />
          </div>

          <div>
            <label className="label">Target Arrival</label>
            <input
              type="date"
              className="input"
              value={targetArrival}
              onChange={(e) => setTargetArrival(e.target.value)}
              disabled={submitting}
              style={{ width: "100%" }}
            />
          </div>
        </div>

        {/* Items Table */}
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ fontSize: 13, fontWeight: 600 }}>Daftar Item ({rows.length})</span>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={addRow}
              disabled={submitting}
              style={{ display: "inline-flex", alignItems: "center", gap: 4, height: 28, fontSize: 12 }}
            >
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <line x1="12" y1="5" x2="12" y2="19" />
                <line x1="5" y1="12" x2="19" y2="12" />
              </svg>
              <span>Tambah Baris</span>
            </button>
          </div>

          <div
            className="table-scroll"
            style={{
              maxHeight: "360px",
              overflowY: "auto",
              border: "1px solid var(--color-border)",
              borderRadius: "var(--radius-md)",
            }}
          >
            <table className="control-table" style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead style={{ position: "sticky", top: 0, zIndex: 1, backgroundColor: "var(--color-bg-raised)" }}>
                <tr>
                  <th style={{ width: 45, textAlign: "center" }}>No</th>
                  <th style={{ width: 130 }}>No. PO</th>
                  <th style={{ minWidth: 160 }}>Description</th>
                  <th style={{ width: 110 }}>Dimension</th>
                  <th style={{ width: 140 }}>Material</th>
                  <th style={{ width: 65, textAlign: "center" }}>Qty</th>
                  <th style={{ width: 40, textAlign: "center" }}></th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row, idx) => (
                  <tr key={row.id}>
                    <td style={{ textAlign: "center", padding: "4px" }}>
                      <input
                        className="input"
                        value={row.no}
                        onChange={(e) => updateRow(idx, "no", e.target.value)}
                        disabled={submitting}
                        style={{ width: "100%", padding: "4px 2px", textAlign: "center", fontSize: 12 }}
                      />
                    </td>
                    <td style={{ padding: "4px" }}>
                      <input
                        className="input"
                        value={row.poNo}
                        onChange={(e) => updateRow(idx, "poNo", e.target.value)}
                        disabled={submitting}
                        style={{ width: "100%", padding: "4px 6px", fontSize: 12 }}
                      />
                    </td>
                    <td style={{ padding: "4px" }}>
                      <input
                        className="input"
                        value={row.description}
                        onChange={(e) => updateRow(idx, "description", e.target.value)}
                        disabled={submitting}
                        style={{ width: "100%", padding: "4px 6px", fontSize: 12 }}
                      />
                    </td>
                    <td style={{ padding: "4px" }}>
                      <input
                        className="input"
                        value={row.dimension}
                        onChange={(e) => updateRow(idx, "dimension", e.target.value)}
                        disabled={submitting}
                        style={{ width: "100%", padding: "4px 6px", fontSize: 12 }}
                      />
                    </td>
                    <td style={{ padding: "4px" }}>
                      <MaterialSelect
                        value={row.material}
                        onChange={(val) => updateRow(idx, "material", val)}
                        disabled={submitting}
                      />
                    </td>
                    <td style={{ textAlign: "center", padding: "4px" }}>
                      <input
                        type="number"
                        min={1}
                        className="input"
                        value={row.qty}
                        onChange={(e) => updateRow(idx, "qty", Number.parseInt(e.target.value, 10) || 1)}
                        disabled={submitting}
                        style={{ width: "100%", padding: "4px 4px", textAlign: "center", fontSize: 12 }}
                      />
                    </td>
                    <td style={{ textAlign: "center", padding: "4px" }}>
                      <button
                        type="button"
                        onClick={() => removeRow(idx)}
                        disabled={rows.length <= 1 || submitting}
                        title="Hapus baris"
                        style={{
                          background: "none",
                          border: "none",
                          cursor: rows.length <= 1 || submitting ? "not-allowed" : "pointer",
                          opacity: rows.length <= 1 ? 0.3 : 1,
                          color: "var(--color-status-problem, #dc2626)",
                          padding: 4,
                          display: "inline-flex",
                          alignItems: "center",
                          justifyContent: "center",
                          borderRadius: 4,
                        }}
                      >
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                          <polyline points="3 6 5 6 21 6" />
                          <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                        </svg>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </Dialog>
  );
}
