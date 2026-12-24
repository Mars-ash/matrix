import { describe, expect, it } from "vitest";
import { formatDisplayDate, formatDisplayDateTime } from "./format";

describe("formatDisplayDate", () => {
  it("formats calendar dates with Indonesian month names", () => {
    expect(formatDisplayDate("2026-12-15")).toBe("15 Des 2026");
    expect(formatDisplayDate("2026-08-01")).toBe("1 Agu 2026");
    expect(formatDisplayDate("2026-05-09")).toBe("9 Mei 2026");
  });

  it("reads YYYY-MM-DD as a calendar day, not UTC midnight", () => {
    expect(formatDisplayDate("2026-01-01")).toBe("1 Jan 2026");
  });

  it("accepts Date objects and timestamps", () => {
    expect(formatDisplayDate(new Date(2026, 9, 15, 23, 59))).toBe("15 Okt 2026");
    expect(formatDisplayDate(new Date(2026, 1, 3).getTime())).toBe("3 Feb 2026");
  });

  it("returns empty for empty input and keeps unparseable text visible", () => {
    expect(formatDisplayDate(undefined)).toBe("");
    expect(formatDisplayDate(null)).toBe("");
    expect(formatDisplayDate("  ")).toBe("");
    expect(formatDisplayDate("minggu depan")).toBe("minggu depan");
  });
});

describe("formatDisplayDateTime", () => {
  it("adds 24-hour time", () => {
    expect(formatDisplayDateTime(new Date(2026, 7, 25, 9, 5))).toBe("25 Agu 2026, 09:05");
  });

  it("shows date-only values without a fake midnight", () => {
    expect(formatDisplayDateTime("2026-08-25")).toBe("25 Agu 2026");
  });
});
