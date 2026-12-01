/**
 * Formats a Date as YYYY-MM-DD in the process's local timezone (e.g. TZ=Europe/Dublin),
 * avoiding UTC off-by-one shifts around midnight.
 */
export function formatLocalDate(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** Formats a Date as YYYY-MM in the process's local timezone. */
export function formatLocalMonth(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

/**
 * Validates a YYYY-MM-DD date string and clamps future dates to today.
 * Optionally rejects dates older than `maxAgeDays` (used only for raw AI
 * extraction to catch hallucinated dates from transaction IDs/barcodes).
 */
export function normalizeReceiptDate(
  value: string | null | undefined,
  options?: { maxAgeDays?: number; now?: Date }
): string {
  const today = formatLocalDate(options?.now ?? new Date());
  if (!value) return today;

  const candidate = value.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(candidate)) return today;

  const [y, m, d] = candidate.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (
    dt.getUTCFullYear() !== y ||
    dt.getUTCMonth() !== m - 1 ||
    dt.getUTCDate() !== d
  ) {
    return today;
  }

  if (candidate > today) return today;

  if (options?.maxAgeDays != null) {
    const [ty, tm, td] = today.split("-").map(Number);
    const diffDays = (Date.UTC(ty, tm - 1, td) - Date.UTC(y, m - 1, d)) / 86_400_000;
    if (diffDays > options.maxAgeDays) {
      return today;
    }
  }

  return candidate;
}
