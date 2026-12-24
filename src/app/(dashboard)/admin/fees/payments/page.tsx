import type { Metadata } from "next";
import { requireAdminWithInstitute } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/page-header";
import { Alert } from "@/components/ui/alert";
import { PaginationControls } from "@/components/ui/pagination-controls";
import { FeesNav } from "@/components/fees/fees-nav";
import {
  PaymentRecorder,
  type PayableAccountOption,
  type PaymentHistoryItem,
} from "@/components/fees/payment-recorder";
import {
  aggregateConfirmedPaymentsByAccount,
  roundMoney,
  type AccountPaymentSummaryRow,
} from "@/lib/fees/currency";
import {
  getPaginationMeta,
  getPaginationRange,
  parsePageParam,
} from "@/lib/pagination";
import type { PaymentMethod } from "@/lib/validations/fees";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Record & Manage Payments",
};

interface AdminFeePaymentsPageProps {
  searchParams: Promise<{ accountId?: string; page?: string }>;
}

const PAYMENTS_PAGE_SIZE = 25;

export default async function AdminFeePaymentsPage({
  searchParams,
}: AdminFeePaymentsPageProps) {
  const ctx = await requireAdminWithInstitute();
  const supabase = await createClient();
  const params = await searchParams;
  const requestedPage = parsePageParam(params.page);
  const { from, to } = getPaginationRange(requestedPage, PAYMENTS_PAGE_SIZE);

  const PAYMENT_AGG_PAGE_SIZE = 1000;

  async function fetchAllConfirmedPaymentsForInstitute() {
    const rows: AccountPaymentSummaryRow[] = [];
    for (let from = 0; ; from += PAYMENT_AGG_PAGE_SIZE) {
      const { data, error } = await supabase
        .from("payments")
        .select("fee_account_id, amount, status")
        .eq("institute_id", ctx.institute.id)
        .in("status", ["confirmed", "corrected"])
        .order("id", { ascending: true })
        .range(from, from + PAYMENT_AGG_PAGE_SIZE - 1);

      if (error) {
        return { data: null, error };
      }
      if (!data || data.length === 0) break;
      rows.push(...data);
      if (data.length < PAYMENT_AGG_PAGE_SIZE) break;
    }
    return { data: rows, error: null };
  }

  const [
    { data: accountRows, error: accountsError },
    { data: instRows, error: instError },
    { data: initialPaymentRows, count: paymentCount, error: paymentsError },
    { data: allConfirmedPayments, error: allPaymentsError },
  ] = await Promise.all([
    supabase
      .from("student_fee_accounts")
      .select(
        `
        id,
        student_label_snapshot,
        final_amount,
        status,
        students ( full_name, student_code ),
        fee_structures ( name )
      `
      )
      .eq("institute_id", ctx.institute.id)
      .neq("status", "cancelled")
      .order("created_at", { ascending: false }),
    supabase
      .from("fee_installments")
      .select(
        "id, fee_account_id, installment_number, amount_due, amount_paid, due_date, status"
      )
      .eq("institute_id", ctx.institute.id)
      .order("installment_number", { ascending: true }),
    supabase
      .from("payments")
      .select(
        `
        id,
        fee_account_id,
        amount,
        payment_method,
        transaction_reference,
        payment_date,
        status,
        remarks,
        students ( full_name, student_code ),
        student_fee_accounts ( student_label_snapshot, fee_structures ( name ) ),
        payment_receipts ( receipt_number )
      `,
        { count: "exact" }
      )
      .eq("institute_id", ctx.institute.id)
      .order("payment_date", { ascending: false })
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .range(from, to),
    fetchAllConfirmedPaymentsForInstitute(),
  ]);

  const pagination = getPaginationMeta(
    requestedPage,
    paymentCount ?? 0,
    PAYMENTS_PAGE_SIZE
  );

  let paymentRows = initialPaymentRows;
  let clampedError = null;
  if (!paymentsError && pagination.isOutOfRange) {
    const clamped = getPaginationRange(
      pagination.currentPage,
      PAYMENTS_PAGE_SIZE
    );
    const retry = await supabase
      .from("payments")
      .select(
        `
        id,
        fee_account_id,
        amount,
        payment_method,
        transaction_reference,
        payment_date,
        status,
        remarks,
        students ( full_name, student_code ),
        student_fee_accounts ( student_label_snapshot, fee_structures ( name ) ),
        payment_receipts ( receipt_number )
      `
      )
      .eq("institute_id", ctx.institute.id)
      .order("payment_date", { ascending: false })
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .range(clamped.from, clamped.to);
    paymentRows = retry.data;
    clampedError = retry.error;
  }

  function buildPageHref(page: number) {
    const sp = new URLSearchParams();
    if (params.accountId) sp.set("accountId", params.accountId);
    if (page > 1) sp.set("page", String(page));
    const qs = sp.toString();
    return qs ? `/admin/fees/payments?${qs}` : "/admin/fees/payments";
  }

  const paidByAcc = aggregateConfirmedPaymentsByAccount(
    allConfirmedPayments ?? []
  );
  const loadError =
    accountsError || instError || paymentsError || clampedError || allPaymentsError;

  const instsByAcc = new Map<string, PayableAccountOption["installments"]>();
  for (const i of instRows ?? []) {
    const arr = instsByAcc.get(i.fee_account_id) ?? [];
    arr.push({
      id: i.id,
      installment_number: i.installment_number,
      amount_due: Number(i.amount_due),
      amount_paid: Number(i.amount_paid),
      due_date: i.due_date,
      status: i.status,
    });
    instsByAcc.set(i.fee_account_id, arr);
  }

  const accounts: PayableAccountOption[] = (accountRows ?? []).map((a) => {
    const stu = Array.isArray(a.students) ? a.students[0] : a.students;
    const fs = Array.isArray(a.fee_structures)
      ? a.fee_structures[0]
      : a.fee_structures;
    const paid = paidByAcc.get(a.id) ?? 0;
    return {
      id: a.id,
      student_name: stu?.full_name ?? a.student_label_snapshot ?? "Student",
      student_code: stu?.student_code ?? "—",
      fee_name: fs?.name ?? "Fee",
      final_amount: Number(a.final_amount),
      total_paid: paid,
      outstanding: Math.max(roundMoney(Number(a.final_amount) - paid), 0),
      installments: instsByAcc.get(a.id) ?? [],
    };
  });

  const payments: PaymentHistoryItem[] = (paymentRows ?? []).map((p) => {
    const stu = Array.isArray(p.students) ? p.students[0] : p.students;
    const acc = Array.isArray(p.student_fee_accounts)
      ? p.student_fee_accounts[0]
      : p.student_fee_accounts;
    const fs = acc?.fee_structures
      ? Array.isArray(acc.fee_structures)
        ? acc.fee_structures[0]
        : acc.fee_structures
      : null;
    const rec = Array.isArray(p.payment_receipts)
      ? p.payment_receipts[0]
      : p.payment_receipts;

    return {
      id: p.id,
      student_name: stu?.full_name ?? acc?.student_label_snapshot ?? "Student",
      student_code: stu?.student_code ?? "—",
      fee_name: fs?.name ?? "Fee",
      amount: Number(p.amount),
      payment_method: p.payment_method as PaymentMethod,
      transaction_reference: p.transaction_reference,
      payment_date: p.payment_date,
      status: p.status as "confirmed" | "reversed" | "corrected",
      remarks: p.remarks,
      receipt_number: rec?.receipt_number ?? null,
    };
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Payments"
        description="Record cash, UPI, bank transfer, or cheque payments and manage audited corrections."
      />
      <FeesNav />
      {loadError && (
        <Alert variant="error" title="Unable to load all payment records">
          Some fee or payment data failed to load. Refresh the page before
          recording a payment.
        </Alert>
      )}
      <PaymentRecorder
        accounts={accounts}
        payments={payments}
        initialAccountId={params.accountId ?? ""}
      />
      {!paymentsError && !clampedError && (
        <PaginationControls
          currentPage={pagination.currentPage}
          totalPages={pagination.totalPages}
          totalCount={pagination.totalCount}
          startItem={pagination.startItem}
          endItem={pagination.endItem}
          prevHref={buildPageHref(pagination.currentPage - 1)}
          nextHref={buildPageHref(pagination.currentPage + 1)}
          label="payments"
        />
      )}
    </div>
  );
}
