"use client";

import React, { type ReactNode } from "react";

export interface TrackerCardField {
  label: string;
  value?: string;
}

interface TrackerCardProps {
  id: string;
  title: string;
  /** JO number (usually a link) shown above the meta line. */
  jo: ReactNode;
  meta?: string;
  fields: TrackerCardField[];
  target?: string;
  deadline?: { text: string; color: string } | null;
  notes?: string;
  /** Field labels still empty; shown as a "Belum lengkap" hint. */
  missing?: string[];
  status: ReactNode;
  action?: ReactNode;
  highlighted?: boolean;
  dimmed?: boolean;
  selected?: boolean;
  onToggleSelect?: () => void;
}

/**
 * Opens the row's edit dialog. Reads "Lengkapi" while required fields are still
 * empty, so rows that need attention stand out without extra columns.
 */
export function TrackerEditButton({
  itemLabel,
  missing,
  onClick,
}: {
  itemLabel: string;
  missing: string[];
  onClick: () => void;
}) {
  const incomplete = missing.length > 0;
  const verb = incomplete ? "Lengkapi" : "Edit";
  return (
    <button
      type="button"
      className={`btn btn-sm tracker-edit-btn ${incomplete ? "is-incomplete" : "btn-secondary"}`}
      onClick={onClick}
      title={incomplete ? `Belum diisi: ${missing.join(", ")}` : "Edit data"}
      aria-label={`${verb} data ${itemLabel}`}
    >
      <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M13.5 2.5l-1-1-9 9-.5 2.5 2.5-.5 9-9z" />
        <path d="M11 3l2 2" />
      </svg>
      {verb}
    </button>
  );
}

/** One PO / subcont tracker row laid out for narrow screens. */
export function TrackerCard({
  id,
  title,
  jo,
  meta,
  fields,
  target,
  deadline,
  notes,
  missing = [],
  status,
  action,
  highlighted,
  dimmed,
  selected,
  onToggleSelect,
}: TrackerCardProps) {
  const className = [
    "tracker-card",
    highlighted ? "row-highlight" : "",
    selected ? "tracker-card-selected" : "",
    dimmed ? "tracker-card-dimmed" : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <article id={id} className={className} aria-label={title}>
      <div className="tracker-card-head">
        {onToggleSelect && (
          <input
            type="checkbox"
            className="tracker-card-check"
            checked={Boolean(selected)}
            onChange={onToggleSelect}
            aria-label={`Pilih ${title}`}
          />
        )}
        <div className="tracker-card-title">
          <div className="tracker-card-name">{title}</div>
          <div className="tracker-card-meta">
            {jo}
            {meta && <span> · {meta}</span>}
          </div>
        </div>
        <div className="tracker-card-status">{status}</div>
      </div>

      <dl className="tracker-card-fields">
        {fields.map((field) => (
          <div key={field.label}>
            <dt>{field.label}</dt>
            <dd className={field.value ? undefined : "is-empty"}>{field.value || "—"}</dd>
          </div>
        ))}
        <div>
          <dt>Target</dt>
          <dd className={target ? undefined : "is-empty"}>
            {target || "—"}
            {deadline && (
              <span
                className="tracker-deadline-chip"
                style={{ color: deadline.color, background: `color-mix(in srgb, ${deadline.color} 12%, transparent)` }}
              >
                {deadline.text}
              </span>
            )}
          </dd>
        </div>
      </dl>

      {notes && <p className="tracker-card-notes">Catatan: {notes}</p>}

      {(missing.length > 0 || action) && (
        <div className="tracker-card-foot">
          {missing.length > 0 ? (
            <span className="tracker-missing-hint">Belum diisi: {missing.join(", ")}</span>
          ) : (
            <span />
          )}
          {action}
        </div>
      )}
    </article>
  );
}
