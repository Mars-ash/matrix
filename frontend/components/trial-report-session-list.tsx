"use client";
import React, { useState } from "react";
import Link from "next/link";
import {
  deriveTrialSessionStatus,
  hasUnpublishedTrialChanges,
} from "@/lib/trial-report";
import type { TrialSession } from "@/lib/types";
import { formatDisplayDate } from "@/lib/format";
import { useAuth } from "@/lib/auth";

interface TrialReportSessionListProps {
  projectId: string;
  joId: string;
  sessions: TrialSession[];
  selectedId: string | null;
  onSelectSession: (id: string) => void;
  printSelectedIds: string[];
  onTogglePrintSelect: (id: string) => void;
  onCreateNew: () => void;
  onDuplicate?: () => void;
  onDeleteSession: (id: string) => void;
}

export function TrialReportSessionList({
  projectId,
  joId,
  sessions,
  selectedId,
  onSelectSession,
  printSelectedIds,
  onTogglePrintSelect,
  onCreateNew,
  onDeleteSession,
}: TrialReportSessionListProps) {
  const { isController, isViewer } = useAuth();
  const printQuery = printSelectedIds
    .map((id) => `sessions=${encodeURIComponent(id)}`)
    .join("&");

  const handleDelete = (sessionId: string, sessionName: string) => {
    if (!confirm(`Hapus trial session "${sessionName}"?`)) return;
    onDeleteSession(sessionId);
  };

  return (
    <div className="trial-session-list">
      <div className="trial-session-list-header">
        <h3 style={{ fontSize: 14, fontWeight: 600, margin: 0 }}>
          Trial Sessions
        </h3>
        {isController && (
          <button
            className="btn btn-primary btn-sm"
            onClick={onCreateNew}
            title="Buat Trial Baru"
            aria-label="Buat Trial Baru"
            style={{
              width: 24,
              height: 24,
              padding: 0,
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: 16,
              fontWeight: 700,
              lineHeight: 1,
            }}
          >
            +
          </button>
        )}
      </div>

      {sessions.length === 0 ? (
        <div
          style={{
            textAlign: "center",
            padding: "24px 12px",
            color: "var(--color-text-muted)",
            fontSize: 13,
          }}
        >
          Belum ada trial session.
        </div>
      ) : (
        <div className="trial-session-items">
          {sessions.map((session) => {
            const isSelected = session.id === selectedId;
            const isPrintSelected = printSelectedIds.includes(session.id);
            const status = deriveTrialSessionStatus(session);
            const isUnpublished = hasUnpublishedTrialChanges(session);

            return (
              <div
                key={session.id}
                className={`trial-session-item ${
                  isSelected ? "trial-session-item-selected" : ""
                }`}
                onClick={() => onSelectSession(session.id)}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 8, flex: 1, minWidth: 0 }}>
                  {!isViewer && (
                    <input
                      type="checkbox"
                      checked={isPrintSelected}
                      style={{ flexShrink: 0, cursor: "pointer" }}
                      onChange={(e) => {
                        e.stopPropagation();
                        onTogglePrintSelect(session.id);
                      }}
                      onClick={(e) => e.stopPropagation()}
                      title="Pilih untuk print"
                    />
                  )}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div
                      style={{
                        fontSize: 13,
                        fontWeight: isSelected ? 700 : 500,
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      }}
                      title={session.name}
                    >
                      {session.name}
                    </div>
                    <div
                      suppressHydrationWarning
                      style={{
                        fontSize: 11,
                        color: "var(--color-text-muted)",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {formatDisplayDate(session.trialDate)} · {(session.findings ?? []).length} temuan
                    </div>
                  </div>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
                  {isController && (
                    isUnpublished ? (
                      <span
                        title="Ada perubahan yang belum di-update"
                        aria-label="Ada perubahan yang belum di-update"
                        style={{
                          width: 7,
                          height: 7,
                          borderRadius: "50%",
                          background: "var(--color-status-in-progress, #d97706)",
                          display: "inline-block",
                        }}
                      />
                    ) : (
                      <span
                        title="Sudah sinkron"
                        aria-label="Sudah sinkron"
                        style={{
                          color: "var(--color-status-done, #0d7c4a)",
                          fontSize: 11,
                          fontWeight: 700,
                          lineHeight: 1,
                        }}
                      >
                        ✓
                      </span>
                    )
                  )}
                  <span
                    className={`trial-status-badge-sm ${
                      status === "Close"
                        ? "trial-status-close"
                        : "trial-status-on-process"
                    }`}
                  >
                    {status}
                  </span>
                  {isController && (
                    <button
                      className="trial-session-delete-btn"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDelete(session.id, session.name);
                      }}
                      title="Hapus session"
                    >
                      ✕
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Print action — hidden for viewer */}
      {sessions.length > 0 && !isViewer && (
        <div className="trial-session-list-footer">
          {printSelectedIds.length > 0 ? (
            <Link
              href={`/projects/${projectId}/jos/${joId}/trial-reports/print?${printQuery}`}
              className="btn btn-primary btn-sm"
              style={{ textDecoration: "none", width: "100%" }}
            >
              Print Terpilih ({printSelectedIds.length})
            </Link>
          ) : (
            <span
              style={{
                fontSize: 11,
                color: "var(--color-text-muted)",
                textAlign: "center",
                display: "block",
              }}
            >
              Centang session untuk print
            </span>
          )}
        </div>
      )}
    </div>
  );
}
