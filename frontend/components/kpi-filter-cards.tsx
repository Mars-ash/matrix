"use client";

/** Which slice of the tracker list is shown: everything active, near deadline, or late. */
export type DeadlineFilter = "all" | "urgent" | "overdue";

export interface KpiFilterCard {
  filter: DeadlineFilter;
  label: string;
  /** Label used on phones, where three cards share one row. */
  shortLabel: string;
  value: number;
  hint: string;
}

interface KpiFilterCardsProps {
  cards: KpiFilterCard[];
  active: DeadlineFilter;
  onChange: (filter: DeadlineFilter) => void;
}

/**
 * Tracker KPI cards that double as filters: tapping "Overdue" shows only the
 * overdue rows; tapping it again, or tapping the "all" card, shows everything.
 */
export function KpiFilterCards({ cards, active, onChange }: KpiFilterCardsProps) {
  return (
    <div className="kpi-grid" role="group" aria-label="Filter berdasarkan deadline">
      {cards.map((card) => {
        const isActive = active === card.filter;
        // A card with nothing to show is a dead end, unless it is the filter in use.
        const isDisabled = card.value === 0 && card.filter !== "all" && !isActive;
        return (
          <button
            key={card.filter}
            type="button"
            className={`kpi-card kpi-card-${card.filter}${isActive ? " is-active" : ""}`}
            aria-pressed={isActive}
            aria-label={`${card.label}: ${card.value}`}
            title={card.filter === "all" ? "Tampilkan semua" : `Tampilkan hanya ${card.label.toLowerCase()}`}
            disabled={isDisabled}
            onClick={() => onChange(isActive || card.filter === "all" ? "all" : card.filter)}
          >
            <span className="kpi-card-label" aria-hidden="true">
              <span className="kpi-label-full">{card.label}</span>
              <span className="kpi-label-short">{card.shortLabel}</span>
            </span>
            <span className="kpi-card-value" aria-hidden="true">{card.value}</span>
            <span className="kpi-card-hint" aria-hidden="true">{card.hint}</span>
          </button>
        );
      })}
    </div>
  );
}

interface KpiFilterNoticeProps {
  label: string;
  shown: number;
  onClear: () => void;
}

/** Reminder above the list that a KPI filter is hiding rows, with a way out. */
export function KpiFilterNotice({ label, shown, onClear }: KpiFilterNoticeProps) {
  return (
    <div className="kpi-filter-notice" role="status">
      <span>
        Filter: <strong>{label}</strong> · {shown} item
      </span>
      <button type="button" className="btn btn-secondary btn-sm" onClick={onClear}>
        Hapus filter ✕
      </button>
    </div>
  );
}
