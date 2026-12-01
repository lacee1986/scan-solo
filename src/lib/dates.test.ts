import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { formatLocalDate, formatLocalMonth, normalizeReceiptDate } from "./dates.ts";

describe("formatLocalDate & formatLocalMonth", () => {
  it("formats local calendar date and month with zero padding", () => {
    const dt = new Date(2026, 2, 5, 0, 30, 0);
    assert.equal(formatLocalDate(dt), "2026-03-05");
    assert.equal(formatLocalMonth(dt), "2026-03");
  });
});

describe("normalizeReceiptDate", () => {
  const now = new Date(2026, 8, 15, 12, 0, 0); // 2026-09-15

  it("accepts valid recent dates", () => {
    assert.equal(normalizeReceiptDate("2026-09-10", { now }), "2026-09-10");
    assert.equal(normalizeReceiptDate(" 2026-09-15 ", { now }), "2026-09-15");
  });

  it("rejects malformed or invalid calendar dates", () => {
    assert.equal(normalizeReceiptDate("2026-02-30", { now }), "2026-09-15");
    assert.equal(normalizeReceiptDate("not-a-date", { now }), "2026-09-15");
    assert.equal(normalizeReceiptDate(null, { now }), "2026-09-15");
  });

  it("clamps future dates to today", () => {
    assert.equal(normalizeReceiptDate("2026-09-16", { now }), "2026-09-15");
  });

  it("clamps dates older than maxAgeDays when configured for AI extraction", () => {
    assert.equal(
      normalizeReceiptDate("2025-09-01", { maxAgeDays: 180, now }),
      "2026-09-15"
    );
  });

  it("preserves historical dates older than 180 days when maxAgeDays is omitted", () => {
    assert.equal(normalizeReceiptDate("2025-09-01", { now }), "2025-09-01");
  });
});
