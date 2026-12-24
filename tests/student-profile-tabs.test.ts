import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  buildStudentAttendanceTabData,
  buildStudentFeesTabData,
  buildStudentTestsTabData,
  type RawAttendanceRow,
  type RawFeeAccountRow,
  type RawFeeInstallmentRow,
  type RawFeePaymentRow,
  type RawTestResultRow,
} from "../src/lib/students/profile-tabs-data";

const STUDENT_ID = "stu-target";
const OTHER_STUDENT_ID = "stu-other";
const INST_ID = "inst-target";
const OTHER_INST_ID = "inst-other";

const TABS_COMPONENT_PATH = path.resolve(
  process.cwd(),
  "src/components/students/student-profile-tabs.tsx"
);
const STUDENT_PAGE_PATH = path.resolve(
  process.cwd(),
  "src/app/(dashboard)/students/[id]/page.tsx"
);

test("buildStudentAttendanceTabData returns student-scoped sorted records and isolates other students/institutes", () => {
  const rows: RawAttendanceRow[] = [
    {
      id: "att-1",
      student_id: STUDENT_ID,
      institute_id: INST_ID,
      status: "present",
      attendance_sessions: {
        id: "sess-1",
        batch_id: "batch-1",
        attendance_date: "2026-12-10",
        batches: { id: "batch-1", name: "Morning A", subjects: { name: "Physics" } },
      },
    },
    {
      id: "att-2",
      student_id: STUDENT_ID,
      institute_id: INST_ID,
      status: "absent",
      attendance_sessions: {
        id: "sess-2",
        batch_id: "batch-1",
        attendance_date: "2026-12-12",
        batches: { id: "batch-1", name: "Morning A", subjects: { name: "Physics" } },
      },
    },
    {
      id: "att-other-stu",
      student_id: OTHER_STUDENT_ID,
      institute_id: INST_ID,
      status: "present",
      attendance_sessions: {
        id: "sess-3",
        batch_id: "batch-1",
        attendance_date: "2026-12-13",
        batches: { id: "batch-1", name: "Morning A", subjects: { name: "Physics" } },
      },
    },
    {
      id: "att-other-inst",
      student_id: STUDENT_ID,
      institute_id: OTHER_INST_ID,
      status: "present",
      attendance_sessions: {
        id: "sess-4",
        batch_id: "batch-2",
        attendance_date: "2026-12-14",
        batches: { id: "batch-2", name: "Other Inst Batch", subjects: { name: "Math" } },
      },
    },
  ];

  const data = buildStudentAttendanceTabData({
    rows,
    studentId: STUDENT_ID,
    instituteId: INST_ID,
  });

  assert.equal(data.error, null);
  assert.equal(data.totalClasses, 2);
  assert.equal(data.presentCount, 1);
  assert.equal(data.absentCount, 1);
  assert.equal(data.attendancePercentage, 50);
  assert.deepEqual(
    data.records.map((r) => r.id),
    ["att-2", "att-1"]
  );
});

test("buildStudentAttendanceTabData handles empty states and query failures", () => {
  const empty = buildStudentAttendanceTabData({
    rows: [],
    studentId: STUDENT_ID,
    instituteId: INST_ID,
  });
  assert.equal(empty.totalClasses, 0);
  assert.equal(empty.attendancePercentage, null);
  assert.equal(empty.error, null);

  const failed = buildStudentAttendanceTabData({
    rows: [],
    studentId: STUDENT_ID,
    instituteId: INST_ID,
    error: "Database timeout",
  });
  assert.equal(failed.error, "Database timeout");
  assert.deepEqual(failed.records, []);
});

test("buildStudentTestsTabData hides unpublished, deleted, other-student, and cross-institute results", () => {
  const rows: RawTestResultRow[] = [
    {
      id: "res-1",
      test_id: "test-1",
      student_id: STUDENT_ID,
      institute_id: INST_ID,
      obtained_marks: 40,
      total_marks: 50,
      percentage: 80,
      result_status: "pass",
      published_at: "2026-12-15T10:00:00Z",
      tests: {
        id: "test-1",
        title: "Unit Test 1",
        subject: "Physics",
        test_type: "online_mcq",
        total_marks: 50,
        exam_date: "2026-12-14",
        starts_at: null,
        status: "published",
        deleted_at: null,
      },
    },
    {
      id: "res-unpublished",
      test_id: "test-2",
      student_id: STUDENT_ID,
      institute_id: INST_ID,
      obtained_marks: 45,
      total_marks: 50,
      percentage: 90,
      result_status: "pass",
      published_at: null,
      tests: {
        id: "test-2",
        title: "Secret Draft Test",
        subject: "Chemistry",
        test_type: "online_mcq",
        total_marks: 50,
        exam_date: "2026-12-16",
        starts_at: null,
        status: "completed",
        deleted_at: null,
      },
    },
    {
      id: "res-deleted",
      test_id: "test-3",
      student_id: STUDENT_ID,
      institute_id: INST_ID,
      obtained_marks: 10,
      total_marks: 50,
      percentage: 20,
      result_status: "fail",
      published_at: "2026-12-10T10:00:00Z",
      tests: {
        id: "test-3",
        title: "Deleted Test",
        subject: "Math",
        test_type: "offline_exam",
        total_marks: 50,
        exam_date: "2026-12-09",
        starts_at: null,
        status: "completed",
        deleted_at: "2026-12-11T00:00:00Z",
      },
    },
    {
      id: "res-other-inst",
      test_id: "test-4",
      student_id: STUDENT_ID,
      institute_id: OTHER_INST_ID,
      obtained_marks: 50,
      total_marks: 50,
      percentage: 100,
      result_status: "pass",
      published_at: "2026-12-16T10:00:00Z",
      tests: {
        id: "test-4",
        title: "Cross-Institute Test",
        subject: "Biology",
        test_type: "online_mcq",
        total_marks: 50,
        exam_date: "2026-12-15",
        starts_at: null,
        status: "published",
        deleted_at: null,
      },
    },
  ];

  const data = buildStudentTestsTabData({
    rows,
    studentId: STUDENT_ID,
    instituteId: INST_ID,
  });

  assert.equal(data.error, null);
  assert.equal(data.publishedCount, 1);
  assert.equal(data.passedCount, 1);
  assert.equal(data.averagePercentage, 80);
  assert.deepEqual(
    data.results.map((r) => r.id),
    ["res-1"]
  );

  const failed = buildStudentTestsTabData({
    rows,
    studentId: STUDENT_ID,
    instituteId: INST_ID,
    error: "Permission denied",
  });
  assert.equal(failed.error, "Permission denied");
  assert.deepEqual(failed.results, []);
});

test("buildStudentFeesTabData calculates accurate totals, excludes reversed/cancelled/foreign rows, and flags overdue installments", () => {
  const accounts: RawFeeAccountRow[] = [
    {
      id: "acc-1",
      student_id: STUDENT_ID,
      institute_id: INST_ID,
      total_amount: 12000,
      discount_amount: 2000,
      final_amount: 10000,
      status: "partially_paid",
      fee_structures: {
        name: "Class 10 Annual Fee",
        payment_frequency: "quarterly",
        subject: "Science",
      },
    },
    {
      id: "acc-cancelled",
      student_id: STUDENT_ID,
      institute_id: INST_ID,
      total_amount: 5000,
      discount_amount: 0,
      final_amount: 5000,
      status: "cancelled",
      fee_structures: { name: "Cancelled Fee", payment_frequency: "one_time", subject: null },
    },
    {
      id: "acc-other-inst",
      student_id: STUDENT_ID,
      institute_id: OTHER_INST_ID,
      total_amount: 99999,
      discount_amount: 0,
      final_amount: 99999,
      status: "unpaid",
      fee_structures: { name: "Other Inst Fee", payment_frequency: "annual", subject: null },
    },
  ];

  const installments: RawFeeInstallmentRow[] = [
    {
      id: "inst-1",
      institute_id: INST_ID,
      fee_account_id: "acc-1",
      installment_number: 1,
      amount_due: 5000,
      amount_paid: 5000,
      due_date: "2026-10-01",
      status: "paid",
    },
    {
      id: "inst-2",
      institute_id: INST_ID,
      fee_account_id: "acc-1",
      installment_number: 2,
      amount_due: 5000,
      amount_paid: 1000,
      due_date: "2026-12-01",
      status: "partial",
    },
    {
      id: "inst-other-inst",
      institute_id: OTHER_INST_ID,
      fee_account_id: "acc-1",
      installment_number: 3,
      amount_due: 9999,
      amount_paid: 0,
      due_date: "2026-11-01",
      status: "pending",
    },
  ];

  const payments: RawFeePaymentRow[] = [
    {
      id: "pmt-1",
      student_id: STUDENT_ID,
      institute_id: INST_ID,
      fee_account_id: "acc-1",
      amount: 5000,
      payment_method: "upi",
      payment_date: "2026-10-01",
      transaction_reference: "UPI123",
      status: "confirmed",
      payment_receipts: { id: "rec-1", receipt_number: "RCP-001", receipt_status: "issued" },
    },
    {
      id: "pmt-2",
      student_id: STUDENT_ID,
      institute_id: INST_ID,
      fee_account_id: "acc-1",
      amount: 1000,
      payment_method: "cash",
      payment_date: "2026-12-02",
      transaction_reference: null,
      status: "corrected",
      payment_receipts: { id: "rec-2", receipt_number: "RCP-002", receipt_status: "regenerated" },
    },
    {
      id: "pmt-reversed",
      student_id: STUDENT_ID,
      institute_id: INST_ID,
      fee_account_id: "acc-1",
      amount: 4000,
      payment_method: "bank_transfer",
      payment_date: "2026-12-05",
      transaction_reference: "REV1",
      status: "reversed",
      payment_receipts: { id: "rec-3", receipt_number: "RCP-003", receipt_status: "void" },
    },
    {
      id: "pmt-other-stu",
      student_id: OTHER_STUDENT_ID,
      institute_id: INST_ID,
      fee_account_id: "acc-1",
      amount: 7000,
      payment_method: "cash",
      payment_date: "2026-12-06",
      transaction_reference: null,
      status: "confirmed",
      payment_receipts: null,
    },
  ];

  const data = buildStudentFeesTabData({
    accounts,
    installments,
    payments,
    studentId: STUDENT_ID,
    instituteId: INST_ID,
    todayIso: "2026-12-23",
  });

  assert.equal(data.error, null);
  assert.equal(data.totalAssigned, 10000);
  assert.equal(data.totalPaid, 6000);
  assert.equal(data.outstandingBalance, 4000);
  assert.equal(data.overdueInstallmentCount, 1);
  assert.equal(data.accounts.length, 2);
  assert.equal(data.installments.length, 2);
  assert.equal(data.payments.length, 3);
  assert.equal(data.payments[0]?.hasDownloadableReceipt, true);
  assert.equal(data.payments[2]?.hasDownloadableReceipt, false);

  const failed = buildStudentFeesTabData({
    accounts,
    installments,
    payments,
    studentId: STUDENT_ID,
    instituteId: INST_ID,
    error: "Fee query failed",
  });
  assert.equal(failed.error, "Fee query failed");
  assert.equal(failed.totalAssigned, 0);
  assert.equal(failed.totalPaid, 0);
});

test("StudentProfileTabs replaces all Phase placeholders and page enforces admin auth, institute scope, and unpublished protection", () => {
  const tabsSource = fs.readFileSync(TABS_COMPONENT_PATH, "utf8");
  assert.doesNotMatch(tabsSource, /coming in Phase 3/i);
  assert.doesNotMatch(tabsSource, /coming in Phase 4/i);
  assert.doesNotMatch(tabsSource, /coming in Phase 5/i);
  assert.match(tabsSource, /formatDateIST\(/);
  assert.match(tabsSource, /formatINR\(/);
  assert.match(tabsSource, /attendanceData\.error/);
  assert.match(tabsSource, /testsData\.error/);
  assert.match(tabsSource, /feesData\.error/);

  const pageSource = fs.readFileSync(STUDENT_PAGE_PATH, "utf8");
  assert.match(pageSource, /requireAdminWithInstitute\(\)/);
  assert.match(pageSource, /\.not\("published_at", "is", null\)/);
  assert.match(pageSource, /\.is\("tests\.deleted_at", null\)/);
  assert.doesNotMatch(pageSource, /from\("test_answers"\)/);
  assert.doesNotMatch(pageSource, /is_correct/);
  assert.doesNotMatch(pageSource, /awarded_marks/);
  assert.match(pageSource, /\.limit\(100\)/);
  assert.match(pageSource, /\.limit\(50\)/);
});
