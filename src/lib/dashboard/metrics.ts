import { roundMoney } from "@/lib/fees/currency";

export function getTodayIsoDateInTimeZone(
  now: Date = new Date(),
  timeZone = "Asia/Kolkata"
): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export interface AttendanceRecordMetricRow {
  status: string;
}

export function countTodayAttendance(rows: AttendanceRecordMetricRow[]): {
  present: number;
  absent: number;
} {
  let present = 0;
  let absent = 0;
  for (const row of rows) {
    if (row.status === "present") present += 1;
    else if (row.status === "absent") absent += 1;
  }
  return { present, absent };
}

export interface FeeAccountMetricRow {
  id: string;
  final_amount: number | string;
  status: string;
}

export interface PaymentMetricRow {
  fee_account_id: string;
  amount: number | string;
  status: string;
}

const VALID_PAYMENT_STATUSES = new Set([
  "confirmed",
  "corrected",
  "completed",
]);

/**
 * Calculates total pending fees across active/non-cancelled student fee accounts,
 * subtracting confirmed/corrected payments per account and excluding reversed/cancelled items.
 */
export function calculatePendingFees(
  accounts: FeeAccountMetricRow[],
  payments: PaymentMetricRow[]
): number {
  const paidByAccount = new Map<string, number>();
  for (const p of payments) {
    if (!VALID_PAYMENT_STATUSES.has(p.status)) continue;
    const amt = Number(p.amount);
    if (!Number.isFinite(amt) || amt <= 0) continue;
    paidByAccount.set(
      p.fee_account_id,
      roundMoney((paidByAccount.get(p.fee_account_id) ?? 0) + amt)
    );
  }

  let totalPending = 0;
  for (const acc of accounts) {
    if (acc.status === "cancelled") continue;
    const finalAmt = Number(acc.final_amount);
    if (!Number.isFinite(finalAmt) || finalAmt <= 0) continue;
    const paid = paidByAccount.get(acc.id) ?? 0;
    const remaining = Math.max(0, roundMoney(finalAmt - paid));
    totalPending = roundMoney(totalPending + remaining);
  }

  return totalPending;
}

export interface TestMetricRow {
  status: string;
  exam_date?: string | null;
  starts_at?: string | null;
  ends_at?: string | null;
  deleted_at?: string | null;
}

/**
 * Counts published, non-deleted tests scheduled for today or a future date
 * in the institute's timezone (default Asia/Kolkata).
 */
export function countUpcomingTests(
  tests: TestMetricRow[],
  now: Date = new Date(),
  timeZone = "Asia/Kolkata"
): number {
  const todayIso = getTodayIsoDateInTimeZone(now, timeZone);
  let count = 0;

  for (const t of tests) {
    if (t.deleted_at) continue;
    if (t.status !== "published") continue;

    if (t.exam_date) {
      if (t.exam_date >= todayIso) count += 1;
      continue;
    }

    if (t.starts_at) {
      const startIso = getTodayIsoDateInTimeZone(new Date(t.starts_at), timeZone);
      if (startIso >= todayIso) {
        count += 1;
      } else if (t.ends_at && new Date(t.ends_at).getTime() >= now.getTime()) {
        count += 1;
      }
      continue;
    }

    // Published test without explicit date window
    count += 1;
  }

  return count;
}
