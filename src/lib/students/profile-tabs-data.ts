import { getTodayIsoDateIST } from "@/lib/date-format";

export interface StudentAttendanceItem {
  id: string;
  batchId: string;
  batchName: string;
  subjectName: string;
  date: string;
  status: "present" | "absent";
}

export interface StudentAttendanceTabData {
  records: StudentAttendanceItem[];
  totalClasses: number;
  presentCount: number;
  absentCount: number;
  attendancePercentage: number | null;
  error: string | null;
}

export interface StudentTestResultItem {
  id: string;
  testId: string;
  title: string;
  subject: string;
  testType: "online_mcq" | "offline_exam" | string;
  testDate: string | null;
  obtainedMarks: number;
  totalMarks: number;
  percentage: number;
  resultStatus: "pass" | "fail" | string;
  publishedAt: string;
}

export interface StudentTestsTabData {
  results: StudentTestResultItem[];
  publishedCount: number;
  passedCount: number;
  averagePercentage: number | null;
  error: string | null;
}

export interface StudentFeeAccountItem {
  id: string;
  structureName: string;
  subject: string | null;
  paymentFrequency: string | null;
  totalAmount: number;
  discountAmount: number;
  finalAmount: number;
  paidAmount: number;
  balanceAmount: number;
  status: string;
}

export interface StudentFeeInstallmentItem {
  id: string;
  feeAccountId: string;
  installmentNumber: number;
  amountDue: number;
  amountPaid: number;
  dueDate: string;
  status: string;
  isOverdue: boolean;
}

export interface StudentFeePaymentItem {
  id: string;
  feeAccountId: string;
  amount: number;
  paymentMethod: string;
  paymentDate: string;
  transactionReference: string | null;
  status: string;
  receiptNumber: string | null;
  hasDownloadableReceipt: boolean;
}

export interface StudentFeesTabData {
  accounts: StudentFeeAccountItem[];
  installments: StudentFeeInstallmentItem[];
  payments: StudentFeePaymentItem[];
  totalAssigned: number;
  totalPaid: number;
  outstandingBalance: number;
  overdueInstallmentCount: number;
  error: string | null;
}

export interface RawAttendanceRow {
  id: string;
  student_id: string;
  institute_id: string;
  status: "present" | "absent";
  attendance_sessions:
    | {
        id: string;
        batch_id: string;
        attendance_date: string;
        batches:
          | {
              id: string;
              name: string;
              subjects: { name: string } | { name: string }[] | null;
            }
          | {
              id: string;
              name: string;
              subjects: { name: string } | { name: string }[] | null;
            }[]
          | null;
      }
    | {
        id: string;
        batch_id: string;
        attendance_date: string;
        batches:
          | {
              id: string;
              name: string;
              subjects: { name: string } | { name: string }[] | null;
            }
          | {
              id: string;
              name: string;
              subjects: { name: string } | { name: string }[] | null;
            }[]
          | null;
      }[]
    | null;
}

export interface RawTestResultRow {
  id: string;
  test_id: string;
  student_id: string;
  institute_id: string;
  obtained_marks: number | string;
  total_marks: number | string;
  percentage: number | string;
  result_status: string;
  published_at: string | null;
  tests:
    | {
        id: string;
        title: string;
        subject: string;
        test_type: string;
        total_marks: number | string;
        exam_date: string | null;
        starts_at: string | null;
        status: string;
        deleted_at: string | null;
      }
    | {
        id: string;
        title: string;
        subject: string;
        test_type: string;
        total_marks: number | string;
        exam_date: string | null;
        starts_at: string | null;
        status: string;
        deleted_at: string | null;
      }[]
    | null;
}

export interface RawFeeAccountRow {
  id: string;
  student_id: string;
  institute_id: string;
  total_amount: number | string;
  discount_amount: number | string;
  final_amount: number | string;
  status: string;
  fee_structures:
    | { name: string; payment_frequency: string; subject: string | null }
    | { name: string; payment_frequency: string; subject: string | null }[]
    | null;
}

export interface RawFeeInstallmentRow {
  id: string;
  institute_id: string;
  fee_account_id: string;
  installment_number: number;
  amount_due: number | string;
  amount_paid: number | string;
  due_date: string;
  status: string;
}

export interface RawFeePaymentRow {
  id: string;
  student_id: string;
  institute_id: string;
  fee_account_id: string;
  amount: number | string;
  payment_method: string;
  payment_date: string;
  transaction_reference: string | null;
  status: string;
  payment_receipts:
    | { id: string; receipt_number: string; receipt_status: string }
    | { id: string; receipt_number: string; receipt_status: string }[]
    | null;
}

function roundCurrency(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function firstOrNull<T>(value: T | T[] | null | undefined): T | null {
  if (!value) return null;
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

export function buildStudentAttendanceTabData(params: {
  rows: readonly RawAttendanceRow[] | null | undefined;
  studentId: string;
  instituteId: string;
  error?: string | null;
}): StudentAttendanceTabData {
  if (params.error) {
    return {
      records: [],
      totalClasses: 0,
      presentCount: 0,
      absentCount: 0,
      attendancePercentage: null,
      error: params.error,
    };
  }

  const records: StudentAttendanceItem[] = [];
  for (const row of params.rows ?? []) {
    if (
      row.student_id !== params.studentId ||
      row.institute_id !== params.instituteId
    ) {
      continue;
    }
    const session = firstOrNull(row.attendance_sessions);
    if (!session) continue;
    const batch = firstOrNull(session.batches);
    const subject = batch ? firstOrNull(batch.subjects) : null;

    records.push({
      id: row.id,
      batchId: session.batch_id,
      batchName: batch?.name ?? "Batch",
      subjectName: subject?.name ?? "Subject",
      date: session.attendance_date,
      status: row.status === "present" ? "present" : "absent",
    });
  }

  records.sort((a, b) => b.date.localeCompare(a.date));

  const totalClasses = records.length;
  const presentCount = records.filter((r) => r.status === "present").length;
  const absentCount = totalClasses - presentCount;
  const attendancePercentage =
    totalClasses > 0 ? Math.round((presentCount / totalClasses) * 100) : null;

  return {
    records,
    totalClasses,
    presentCount,
    absentCount,
    attendancePercentage,
    error: null,
  };
}

export function buildStudentTestsTabData(params: {
  rows: readonly RawTestResultRow[] | null | undefined;
  studentId: string;
  instituteId: string;
  error?: string | null;
}): StudentTestsTabData {
  if (params.error) {
    return {
      results: [],
      publishedCount: 0,
      passedCount: 0,
      averagePercentage: null,
      error: params.error,
    };
  }

  const results: StudentTestResultItem[] = [];
  for (const row of params.rows ?? []) {
    // Strictly enforce student/institute ownership and published-only visibility.
    if (
      row.student_id !== params.studentId ||
      row.institute_id !== params.instituteId ||
      !row.published_at
    ) {
      continue;
    }
    const test = firstOrNull(row.tests);
    if (!test || test.deleted_at) continue;

    results.push({
      id: row.id,
      testId: row.test_id,
      title: test.title,
      subject: test.subject,
      testType: test.test_type,
      testDate: test.exam_date ?? test.starts_at ?? row.published_at,
      obtainedMarks: Number(row.obtained_marks),
      totalMarks: Number(row.total_marks || test.total_marks),
      percentage: Number(row.percentage),
      resultStatus: row.result_status,
      publishedAt: row.published_at,
    });
  }

  results.sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));

  const publishedCount = results.length;
  const passedCount = results.filter((r) => r.resultStatus === "pass").length;
  const averagePercentage =
    publishedCount > 0
      ? roundCurrency(
          results.reduce((sum, r) => sum + r.percentage, 0) / publishedCount
        )
      : null;

  return {
    results,
    publishedCount,
    passedCount,
    averagePercentage,
    error: null,
  };
}

export function buildStudentFeesTabData(params: {
  accounts: readonly RawFeeAccountRow[] | null | undefined;
  installments: readonly RawFeeInstallmentRow[] | null | undefined;
  payments: readonly RawFeePaymentRow[] | null | undefined;
  studentId: string;
  instituteId: string;
  todayIso?: string;
  error?: string | null;
}): StudentFeesTabData {
  if (params.error) {
    return {
      accounts: [],
      installments: [],
      payments: [],
      totalAssigned: 0,
      totalPaid: 0,
      outstandingBalance: 0,
      overdueInstallmentCount: 0,
      error: params.error,
    };
  }

  const today = params.todayIso ?? getTodayIsoDateIST();

  const scopedAccounts = (params.accounts ?? []).filter(
    (a) =>
      a.student_id === params.studentId &&
      a.institute_id === params.instituteId
  );
  const scopedAccountIds = new Set(scopedAccounts.map((a) => a.id));

  const scopedPayments = (params.payments ?? []).filter(
    (p) =>
      p.student_id === params.studentId &&
      p.institute_id === params.instituteId
  );

  const paidByAccount = new Map<string, number>();
  let totalPaid = 0;

  for (const payment of scopedPayments) {
    if (payment.status === "confirmed" || payment.status === "corrected") {
      const amount = Number(payment.amount);
      totalPaid += amount;
      paidByAccount.set(
        payment.fee_account_id,
        roundCurrency((paidByAccount.get(payment.fee_account_id) ?? 0) + amount)
      );
    }
  }
  totalPaid = roundCurrency(totalPaid);

  const accounts: StudentFeeAccountItem[] = scopedAccounts.map((acc) => {
    const structure = firstOrNull(acc.fee_structures);
    const totalAmount = roundCurrency(Number(acc.total_amount));
    const discountAmount = roundCurrency(Number(acc.discount_amount));
    const finalAmount = roundCurrency(Number(acc.final_amount));
    const paidAmount = roundCurrency(paidByAccount.get(acc.id) ?? 0);
    const balanceAmount =
      acc.status === "cancelled"
        ? 0
        : roundCurrency(Math.max(0, finalAmount - paidAmount));

    return {
      id: acc.id,
      structureName: structure?.name ?? "Fee Account",
      subject: structure?.subject ?? null,
      paymentFrequency: structure?.payment_frequency ?? null,
      totalAmount,
      discountAmount,
      finalAmount,
      paidAmount,
      balanceAmount,
      status: acc.status,
    };
  });

  const totalAssigned = roundCurrency(
    accounts
      .filter((a) => a.status !== "cancelled")
      .reduce((sum, a) => sum + a.finalAmount, 0)
  );
  const outstandingBalance = roundCurrency(
    Math.max(0, totalAssigned - totalPaid)
  );

  const installments: StudentFeeInstallmentItem[] = (params.installments ?? [])
    .filter(
      (i) =>
        i.institute_id === params.instituteId &&
        scopedAccountIds.has(i.fee_account_id)
    )
    .map((inst) => {
      const isOverdue =
        inst.status !== "paid" &&
        inst.status !== "cancelled" &&
        inst.due_date < today;
      return {
        id: inst.id,
        feeAccountId: inst.fee_account_id,
        installmentNumber: inst.installment_number,
        amountDue: roundCurrency(Number(inst.amount_due)),
        amountPaid: roundCurrency(Number(inst.amount_paid)),
        dueDate: inst.due_date,
        status: inst.status,
        isOverdue,
      };
    })
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));

  const overdueInstallmentCount = installments.filter((i) => i.isOverdue).length;

  const payments: StudentFeePaymentItem[] = scopedPayments.map((pmt) => {
    const receipt = firstOrNull(pmt.payment_receipts);
    const hasDownloadableReceipt = Boolean(
      receipt && pmt.status !== "reversed" && receipt.receipt_status !== "void"
    );
    return {
      id: pmt.id,
      feeAccountId: pmt.fee_account_id,
      amount: roundCurrency(Number(pmt.amount)),
      paymentMethod: pmt.payment_method,
      paymentDate: pmt.payment_date,
      transactionReference: pmt.transaction_reference,
      status: pmt.status,
      receiptNumber: receipt?.receipt_number ?? null,
      hasDownloadableReceipt,
    };
  });

  return {
    accounts,
    installments,
    payments,
    totalAssigned,
    totalPaid,
    outstandingBalance,
    overdueInstallmentCount,
    error: null,
  };
}

export const EMPTY_ATTENDANCE_TAB_DATA: StudentAttendanceTabData = {
  records: [],
  totalClasses: 0,
  presentCount: 0,
  absentCount: 0,
  attendancePercentage: null,
  error: null,
};

export const EMPTY_TESTS_TAB_DATA: StudentTestsTabData = {
  results: [],
  publishedCount: 0,
  passedCount: 0,
  averagePercentage: null,
  error: null,
};

export const EMPTY_FEES_TAB_DATA: StudentFeesTabData = {
  accounts: [],
  installments: [],
  payments: [],
  totalAssigned: 0,
  totalPaid: 0,
  outstandingBalance: 0,
  overdueInstallmentCount: 0,
  error: null,
};
