"use client";
import React, { useState, useCallback } from "react";
import type { ControlStatus } from "@/lib/types";
import { STATUSES } from "@/lib/types";
import { Dialog } from "./dialog";
import { StatusBadge } from "./status-badge";
import { useAuth } from "@/lib/auth";

interface StatusSelectProps {
  value: ControlStatus;
  notes: string;
  process?: string;
  allowedStatuses?: ControlStatus[];
  onChange: (status: ControlStatus, notes: string) => void;
  width?: number | string;
}

export function StatusSelect({
  value,
  notes,
  process,
  allowedStatuses,
  onChange,
  width = 115,
}: StatusSelectProps) {
  const { isViewer } = useAuth();
  const [pendingProblem, setPendingProblem] = useState(false);
  const [problemNotes, setProblemNotes] = useState("");
  const [notesError, setNotesError] = useState("");

  const handleChange = useCallback(
    (e: React.ChangeEvent<HTMLSelectElement>) => {
      const newStatus = e.target.value as ControlStatus;
      if (newStatus === "Problem") {
        setProblemNotes("");
        setNotesError("");
        setPendingProblem(true);
      } else {
        onChange(newStatus, "");
      }
    },
    [onChange]
  );

  const handleConfirmProblem = useCallback(() => {
    if (!problemNotes.trim()) {
      setNotesError("Catatan wajib diisi kalau status Problem.");
      return;
    }
    onChange("Problem", problemNotes.trim());
    setPendingProblem(false);
  }, [problemNotes, onChange]);

  const handleCancelProblem = useCallback(() => {
    setPendingProblem(false);
    setProblemNotes("");
    setNotesError("");
  }, []);

  const accessibleName = process ? `Status ${process}` : "Status";

  if (isViewer && value === "-") {
    // Not applicable: a quiet dash, so the cells that matter stand out.
    return (
      <span className="status-na-text" style={{ width, minWidth: width, maxWidth: width }} title="Tidak berlaku">
        –
      </span>
    );
  }

  if (isViewer) {
    return (
      <span
        title={notes ? `Problem: ${notes}` : undefined}
        style={{
          cursor: "default",
          display: "inline-flex",
          justifyContent: "center",
          alignItems: "center",
          width,
          minWidth: width,
          maxWidth: width,
          boxSizing: "border-box",
        }}
      >
        <StatusBadge status={value} style={{ width: "100%", justifyContent: "center" }} />
      </span>
    );
  }

  // Determine select color based on current status
  const statusColorVar: Record<ControlStatus, string> = {
    "-": "var(--color-status-na)",
    "Not Started": "var(--color-status-not-started)",
    "In Progress": "var(--color-status-in-progress)",
    "In Progress SC": "var(--color-status-in-progress)",
    Done: "var(--color-status-done)",
    Problem: "var(--color-status-problem)",
  };

  const statusBgVar: Record<ControlStatus, string> = {
    "-": "var(--color-status-na-bg)",
    "Not Started": "var(--color-status-not-started-bg)",
    "In Progress": "var(--color-status-in-progress-bg)",
    "In Progress SC": "var(--color-status-in-progress-bg)",
    Done: "var(--color-status-done-bg)",
    Problem: "var(--color-status-problem-bg)",
  };

  const availableStatuses = (allowedStatuses || STATUSES.filter((s) => {
    if (s === "In Progress SC") {
      return ["Machining", "Hardening", "Wirecut"].includes(process || "");
    }
    return true;
  })).slice();

  if (!allowedStatuses && !availableStatuses.includes(value)) {
    availableStatuses.unshift(value);
  }

  const selectValue = availableStatuses.includes(value) ? value : availableStatuses[0];
  // "-" (not applicable) is drawn as a quiet dash; the select look comes back on hover/focus (globals.css).
  const isNa = selectValue === "-";

  return (
    <>
      <select
        className={`select status-select${isNa ? " is-na" : ""}`}
        value={selectValue}
        onChange={handleChange}
        aria-label={accessibleName}
        title={isNa ? "Tidak berlaku — klik untuk ubah status" : undefined}
        style={{
          color: statusColorVar[selectValue],
          fontSize: 12,
          fontWeight: 600,
          padding: isNa ? "4px 8px" : "4px 20px 4px 8px", // Clean right padding for chevron
          width,
          minWidth: width,
          maxWidth: width,
          boxSizing: "border-box",
          backgroundColor: isNa ? undefined : statusBgVar[selectValue],
          borderColor: "transparent",
          textAlign: "center",
          display: "block",
          margin: "0 auto",
        }}
      >
        {availableStatuses.map((s) => (
          <option
            key={s}
            value={s}
            style={{
              color: "var(--color-text)",
              backgroundColor: "var(--color-bg-raised)",
            }}
          >
            {s}
          </option>
        ))}
      </select>

      {/* Notes indicator removed in favor of Activity Log */}

      {/* Problem notes dialog */}
      <Dialog
        open={pendingProblem}
        onClose={handleCancelProblem}
        title="Problem Notes Required"
        footer={
          <>
            <button className="btn btn-secondary" onClick={handleCancelProblem}>
              Cancel
            </button>
            <button className="btn btn-danger" onClick={handleConfirmProblem}>
              Confirm Problem
            </button>
          </>
        }
      >
        <textarea
          className="input"
          placeholder="Describe the problem..."
          value={problemNotes}
          onChange={(e) => {
            setProblemNotes(e.target.value);
            if (e.target.value.trim()) setNotesError("");
          }}
          rows={3}
          autoFocus
        />
        {notesError && <p className="error-text">{notesError}</p>}
      </Dialog>
    </>
  );
}
