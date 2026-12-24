"use client";

interface ReorderControlsProps {
  /** What the buttons act on, used in their accessible names, e.g. "temuan 2" or "masalah #1". */
  itemLabel: string;
  isFirst: boolean;
  isLast: boolean;
  onMove: (direction: "up" | "down") => void;
  onDelete: () => void;
}

/**
 * Move up / move down / delete for one entry of a trial report. Sized for fingers
 * on phones (see .reorder-btn), with delete set apart from the move buttons.
 */
export function ReorderControls({ itemLabel, isFirst, isLast, onMove, onDelete }: ReorderControlsProps) {
  return (
    <div className="reorder-controls" role="group" aria-label={`Atur ${itemLabel}`}>
      <button
        type="button"
        className="reorder-btn"
        disabled={isFirst}
        onClick={() => onMove("up")}
        aria-label={`Pindah ${itemLabel} ke atas`}
        title="Pindah ke atas"
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <polyline points="18 15 12 9 6 15" />
        </svg>
      </button>
      <button
        type="button"
        className="reorder-btn"
        disabled={isLast}
        onClick={() => onMove("down")}
        aria-label={`Pindah ${itemLabel} ke bawah`}
        title="Pindah ke bawah"
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <polyline points="6 9 12 15 18 9" />
        </svg>
      </button>
      <button
        type="button"
        className="reorder-btn is-danger"
        onClick={onDelete}
        aria-label={`Hapus ${itemLabel}`}
        title={`Hapus ${itemLabel}`}
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M3 6h18" />
          <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" />
          <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" />
        </svg>
      </button>
    </div>
  );
}
