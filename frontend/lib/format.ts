// ---------------------------------------------------------------------------
// Formatting helpers — dates, percentages, labels.
// ---------------------------------------------------------------------------

/** Format a progress value. `null` → "-". */
export function formatProgress(value: number | null): string {
  if (value === null) return "-";
  return `${Math.round(value)}%`;
}

/**
 * Format a date to `dd-mm-yy` (e.g. "02-11-26").
 * Returns "-" if null, undefined, or invalid.
 */
export function formatDdMmYy(dateInput: string | number | Date | null | undefined): string {
  if (!dateInput) return "-";
  if (typeof dateInput === "string") {
    const trimmed = dateInput.trim();
    if (!trimmed) return "-";
    const dateOnlyMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (dateOnlyMatch) {
      const [, y, m, d] = dateOnlyMatch;
      return `${d}-${m}-${y.slice(-2)}`;
    }
  }
  const d = new Date(dateInput);
  if (isNaN(d.getTime())) return "-";
  const day = String(d.getDate()).padStart(2, "0");
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const year = String(d.getFullYear()).slice(-2);
  return `${day}-${month}-${year}`;
}

const MS_PER_DAY = 1000 * 60 * 60 * 24;

/**
 * Compute whole-day difference (`targetDate - referenceDate`) by calendar day.
 * Date-only `YYYY-MM-DD` strings are treated as calendar dates so timezone offsets
 * never shift deadlines across day boundaries.
 */
export function getCalendarDayDiff(
  targetDate: string | undefined,
  referenceDate: Date = new Date()
): number | null {
  if (!targetDate) return null;
  const trimmed = targetDate.trim();
  if (!trimmed) return null;

  let targetUtcDay: number;
  const dateOnlyMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (dateOnlyMatch) {
    const year = Number(dateOnlyMatch[1]);
    const month = Number(dateOnlyMatch[2]);
    const day = Number(dateOnlyMatch[3]);
    const utcDate = new Date(Date.UTC(year, month - 1, day));
    if (
      utcDate.getUTCFullYear() !== year ||
      utcDate.getUTCMonth() !== month - 1 ||
      utcDate.getUTCDate() !== day
    ) {
      return null;
    }
    targetUtcDay = utcDate.getTime();
  } else {
    const parsed = new Date(trimmed);
    if (Number.isNaN(parsed.getTime())) return null;
    targetUtcDay = Date.UTC(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
  }

  if (Number.isNaN(referenceDate.getTime())) return null;
  const referenceUtcDay = Date.UTC(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate()
  );

  return Math.round((targetUtcDay - referenceUtcDay) / MS_PER_DAY);
}

// ---------------------------------------------------------------------------
// Display dates — the one format the UI shows: "15 Des 2026" / "15 Des 2026, 10:00".
// (Date inputs keep the browser's native picker; print documents keep their own format.)
// ---------------------------------------------------------------------------

const ID_MONTHS_SHORT = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];

type DateInput = string | number | Date | null | undefined;

/** Parses input into a local Date; `YYYY-MM-DD` is read as a calendar day, not UTC midnight. */
function toLocalDate(input: DateInput): Date | null {
  if (input === null || input === undefined || input === "") return null;
  if (typeof input === "string") {
    const trimmed = input.trim();
    if (!trimmed) return null;
    const dateOnly = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (dateOnly) {
      const d = new Date(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3]));
      return Number.isNaN(d.getTime()) ? null : d;
    }
    const d = new Date(trimmed);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const d = new Date(input);
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * "15 Des 2026". Empty input gives "", unparseable text is returned unchanged
 * so stored data is never hidden.
 */
export function formatDisplayDate(input: DateInput): string {
  const d = toLocalDate(input);
  if (!d) return typeof input === "string" ? input.trim() : "";
  return `${d.getDate()} ${ID_MONTHS_SHORT[d.getMonth()]} ${d.getFullYear()}`;
}

/** "15 Des 2026, 10:00". A date-only input shows just the date. */
export function formatDisplayDateTime(input: DateInput): string {
  if (typeof input === "string" && /^\d{4}-\d{2}-\d{2}$/.test(input.trim())) {
    return formatDisplayDate(input);
  }
  const d = toLocalDate(input);
  if (!d) return typeof input === "string" ? input.trim() : "";
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `${formatDisplayDate(d)}, ${hh}:${mm}`;
}

/** Format an ISO-8601 timestamp to a short readable string. */
export function formatTimestamp(iso: string): string {
  return formatDisplayDateTime(iso);
}

/** Generate a valid RFC4122 v4 UUID string. */
export function uid(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

/**
 * Format photo preview URL so it works seamlessly regardless of hostname,
 * protocol (HTTP vs HTTPS), local dev port, or tunnel proxies.
 */
export function formatPhotoUrl(url?: string): string {
  if (!url) return "";
  if (url.startsWith("data:") || url.startsWith("blob:")) return url;
  const storageIndex = url.indexOf("/storage/");
  if (storageIndex !== -1) {
    return url.substring(storageIndex);
  }
  return url;
}
