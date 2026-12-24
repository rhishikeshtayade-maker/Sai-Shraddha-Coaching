import test from "node:test";
import assert from "node:assert/strict";
import {
  calculatePendingFees,
  countTodayAttendance,
  countUpcomingTests,
  getTodayIsoDateInTimeZone,
} from "../src/lib/dashboard/metrics";
import { formatINR } from "../src/lib/fees/currency";

test("countTodayAttendance counts present and absent records and returns 0 when empty", () => {
  assert.deepEqual(countTodayAttendance([]), { present: 0, absent: 0 });
  assert.deepEqual(
    countTodayAttendance([
      { status: "present" },
      { status: "present" },
      { status: "absent" },
      { status: "present" },
    ]),
    { present: 3, absent: 1 }
  );
});

test("calculatePendingFees updates on confirmed payments, excludes reversed payments and cancelled accounts", () => {
  const accounts = [
    { id: "acc-1", final_amount: 15000, status: "partially_paid" },
    { id: "acc-2", final_amount: 10000, status: "active" },
    { id: "acc-cancelled", final_amount: 8000, status: "cancelled" },
  ];

  // Initial: no payments
  assert.equal(calculatePendingFees(accounts, []), 25000);
  assert.equal(formatINR(calculatePendingFees([], [])), "₹0");

  // Record confirmed payment of 5000 on acc-1
  const afterPay = calculatePendingFees(accounts, [
    { fee_account_id: "acc-1", amount: 5000, status: "confirmed" },
  ]);
  assert.equal(afterPay, 20000);

  // Reversing a payment restores pending fees
  const afterReverse = calculatePendingFees(accounts, [
    { fee_account_id: "acc-1", amount: 5000, status: "reversed" },
  ]);
  assert.equal(afterReverse, 25000);
});

test("countUpcomingTests counts only non-deleted published tests for today or future in Asia/Kolkata", () => {
  const now = new Date("2026-12-02T10:00:00Z"); // 2026-12-02 in Asia/Kolkata
  assert.equal(getTodayIsoDateInTimeZone(now, "Asia/Kolkata"), "2026-12-02");

  const count = countUpcomingTests(
    [
      // Included: published today (exam_date)
      { status: "published", exam_date: "2026-12-02", deleted_at: null },
      // Included: published future (starts_at)
      { status: "published", starts_at: "2026-12-05T09:00:00+05:30", deleted_at: null },
      // Included: published without date restriction
      { status: "published", deleted_at: null },
      // Excluded: draft
      { status: "draft", exam_date: "2026-12-10", deleted_at: null },
      // Excluded: completed
      { status: "completed", exam_date: "2026-12-10", deleted_at: null },
      // Excluded: past exam_date
      { status: "published", exam_date: "2026-11-30", deleted_at: null },
      // Excluded: soft-deleted / cancelled
      { status: "published", exam_date: "2026-12-10", deleted_at: "2026-12-01T12:00:00Z" },
    ],
    now,
    "Asia/Kolkata"
  );

  assert.equal(count, 3);
  assert.equal(countUpcomingTests([], now, "Asia/Kolkata"), 0);
});
