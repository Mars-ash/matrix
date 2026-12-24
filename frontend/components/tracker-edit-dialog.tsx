"use client";

import React, { useState } from "react";
import { Dialog } from "./dialog";

export interface TrackerEditValues {
  qty: number;
  supplier: string;
  /** PO rows only. */
  poNo?: string;
  /** PO rows only. */
  poDate?: string;
  targetArrival: string;
  notes: string;
}

interface TrackerEditDialogProps {
  variant: "po" | "subcont";
  /** Shown under the title so the user knows which row they are editing. */
  context: string;
  initial: TrackerEditValues;
  suppliers: string[];
  onClose: () => void;
  onSave: (values: TrackerEditValues) => void;
}

/**
 * Edits every field of one PO / subcont tracker row in one place, so the tracker
 * tables can stay plain read-only text. Mount it only while open: its form state
 * is initialised from `initial` on mount.
 */
export function TrackerEditDialog({ variant, context, initial, suppliers, onClose, onSave }: TrackerEditDialogProps) {
  const [values, setValues] = useState<TrackerEditValues>(initial);
  // Kept as text so clearing the field shows an empty box rather than "0".
  const [qtyText, setQtyText] = useState(String(initial.qty));
  const isPo = variant === "po";
  const idPrefix = `tracker-edit-${variant}`;

  const set = <K extends keyof TrackerEditValues>(key: K, value: TrackerEditValues[K]) =>
    setValues((prev) => ({ ...prev, [key]: value }));

  const supplierOptions =
    values.supplier && !suppliers.includes(values.supplier) ? [values.supplier, ...suppliers] : suppliers;

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const qty = Number.parseInt(qtyText, 10);
    onSave({
      ...values,
      qty: Number.isNaN(qty) || qty < 1 ? 1 : qty,
      supplier: values.supplier.trim(),
      poNo: values.poNo?.trim(),
      notes: values.notes.trim(),
    });
  };

  return (
    <Dialog
      open
      onClose={onClose}
      title={isPo ? "Edit Data PO" : "Edit Data Subcont"}
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Batal
          </button>
          <button type="submit" form={`${idPrefix}-form`} className="btn btn-primary">
            Simpan
          </button>
        </>
      }
    >
      <form id={`${idPrefix}-form`} onSubmit={handleSubmit} className="tracker-edit-form">
        <p className="tracker-edit-context">{context}</p>

        <div className="tracker-edit-grid">
          <div>
            <label className="label" htmlFor={`${idPrefix}-supplier`}>Supplier</label>
            <select
              id={`${idPrefix}-supplier`}
              className="select"
              value={values.supplier}
              onChange={(e) => set("supplier", e.target.value)}
            >
              <option value="">Pilih supplier</option>
              {supplierOptions.map((sup) => (
                <option key={sup} value={sup}>
                  {sup}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="label" htmlFor={`${idPrefix}-qty`}>Qty</label>
            <input
              id={`${idPrefix}-qty`}
              type="number"
              className="input"
              min={1}
              required
              inputMode="numeric"
              value={qtyText}
              onChange={(e) => setQtyText(e.target.value)}
            />
          </div>

          {isPo && (
            <>
              <div>
                <label className="label" htmlFor={`${idPrefix}-pono`}>No. PO</label>
                <input
                  id={`${idPrefix}-pono`}
                  className="input"
                  value={values.poNo ?? ""}
                  onChange={(e) => set("poNo", e.target.value)}
                  placeholder="Contoh: PO-MTL-126110-021"
                />
              </div>

              <div>
                <label className="label" htmlFor={`${idPrefix}-podate`}>Tanggal PO</label>
                <input
                  id={`${idPrefix}-podate`}
                  type="date"
                  className="input"
                  value={values.poDate ?? ""}
                  onChange={(e) => set("poDate", e.target.value)}
                />
              </div>
            </>
          )}

          <div>
            <label className="label" htmlFor={`${idPrefix}-target`}>Target Arrival</label>
            <input
              id={`${idPrefix}-target`}
              type="date"
              className="input"
              value={values.targetArrival}
              onChange={(e) => set("targetArrival", e.target.value)}
            />
          </div>
        </div>

        <div>
          <label className="label" htmlFor={`${idPrefix}-notes`}>Catatan</label>
          <textarea
            id={`${idPrefix}-notes`}
            className="input"
            rows={3}
            value={values.notes}
            onChange={(e) => set("notes", e.target.value)}
            placeholder={isPo ? "Tulis catatan PO..." : "Tulis catatan subcont..."}
          />
        </div>
      </form>
    </Dialog>
  );
}
