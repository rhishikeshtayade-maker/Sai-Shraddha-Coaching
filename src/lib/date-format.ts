export const IST_TIMEZONE = "Asia/Kolkata";

const DATE_ONLY_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Formats either a calendar date (`YYYY-MM-DD`) without timezone day-shift
 * or a timestamp in India Standard Time (`Asia/Kolkata`).
 * Uses fixed locale & timezone so SSR and client hydration always match.
 */
export function formatDateIST(value: string | Date | null | undefined): string {
  if (!value) return "—";

  if (typeof value === "string" && DATE_ONLY_RE.test(value.trim())) {
    const parsed = new Date(`${value.trim()}T00:00:00Z`);
    if (Number.isNaN(parsed.getTime())) return "—";
    return new Intl.DateTimeFormat("en-IN", {
      dateStyle: "medium",
      timeZone: "UTC",
    }).format(parsed);
  }

  const parsed = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(parsed.getTime())) return "—";
  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeZone: IST_TIMEZONE,
  }).format(parsed);
}

/**
 * Formats a timestamp with date and short time in India Standard Time (`Asia/Kolkata`).
 * Uses fixed locale & timezone so SSR and client hydration always match.
 */
export function formatDateTimeIST(
  value: string | Date | null | undefined
): string {
  if (!value) return "—";
  const parsed = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(parsed.getTime())) return "—";
  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: IST_TIMEZONE,
  }).format(parsed);
}

/**
 * Returns today's calendar date (`YYYY-MM-DD`) in `Asia/Kolkata`.
 */
export function getTodayIsoDateIST(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: IST_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}
