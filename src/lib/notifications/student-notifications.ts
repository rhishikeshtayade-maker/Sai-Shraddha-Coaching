import { formatINR } from "@/lib/fees/currency";
import { formatDateIST } from "@/lib/date-format";

export interface BuiltStudentNotification {
  type: "fee_payment" | "fee_reminder" | "test_result";
  title: string;
  message: string;
  link_url: string;
  dedupe_key: string;
  metadata: Record<string, string | number | null>;
}

function formatScoreNumber(value: number): string {
  const num = Number(value);
  if (!Number.isFinite(num)) return "0";
  return Number.isInteger(num) ? String(num) : num.toFixed(2).replace(/\.?0+$/, "");
}

export function buildFeePaymentNotification(params: {
  paymentId: string;
  amount: number;
  receiptNumber?: string | null;
  paymentDate?: string | null;
}): BuiltStudentNotification {
  const formattedAmount = formatINR(params.amount);
  const receiptSuffix = params.receiptNumber
    ? ` (Receipt ${params.receiptNumber})`
    : "";
  const dateSuffix = params.paymentDate
    ? ` on ${formatDateIST(params.paymentDate)}`
    : "";

  return {
    type: "fee_payment",
    title: `Payment of ${formattedAmount} received`,
    message: `Payment of ${formattedAmount} received${dateSuffix}${receiptSuffix}.`,
    link_url: "/student/fees",
    dedupe_key: `fee:pay:${params.paymentId}`,
    metadata: {
      payment_id: params.paymentId,
      amount: params.amount,
      receipt_number: params.receiptNumber ?? null,
      payment_date: params.paymentDate ?? null,
    },
  };
}

export function buildFeeReminderNotification(params: {
  feeAccountId: string;
  amountDue: number;
  reminderDate: string;
  structureName?: string | null;
}): BuiltStudentNotification {
  const formattedDue = formatINR(params.amountDue);
  const label = params.structureName ? ` for ${params.structureName}` : "";

  return {
    type: "fee_reminder",
    title: `Fee due: ${formattedDue}`,
    message: `Fee due: ${formattedDue}${label}. Please contact the institute office to complete payment.`,
    link_url: "/student/fees",
    dedupe_key: `fee:due:${params.feeAccountId}:${params.reminderDate}`,
    metadata: {
      fee_account_id: params.feeAccountId,
      amount_due: params.amountDue,
      reminder_date: params.reminderDate,
      structure_name: params.structureName ?? null,
    },
  };
}

export function buildTestResultNotification(params: {
  testId: string;
  testTitle: string;
  obtainedMarks: number;
  totalMarks: number;
}): BuiltStudentNotification {
  const obtained = formatScoreNumber(params.obtainedMarks);
  const total = formatScoreNumber(params.totalMarks);
  const summary = `Results out for ${params.testTitle}: ${obtained}/${total}`;

  return {
    type: "test_result",
    title: summary,
    message: `${summary}. Tap to view your result details.`,
    link_url: `/student/tests/${params.testId}`,
    dedupe_key: `test:res:${params.testId}`,
    metadata: {
      test_id: params.testId,
      test_title: params.testTitle,
      obtained_marks: params.obtainedMarks,
      total_marks: params.totalMarks,
    },
  };
}
