import type { Metadata } from "next";
import {
  IndianRupee,
  Download,
  CalendarClock,
  CheckCircle2,
  AlertCircle,
  Receipt,
  Info,
} from "lucide-react";
import { getStudentPortalData } from "@/lib/student/portal-data";
import { createClient } from "@/lib/supabase/server";
import { formatINR } from "@/lib/fees/currency";
import { formatDateIST } from "@/lib/date-format";
import {
  PAYMENT_METHOD_LABELS,
  type PaymentMethod,
} from "@/lib/validations/fees";
import { PageHeader } from "@/components/ui/page-header";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Fees & Receipts",
};

interface FeeAccountRow {
  id: string;
  total_amount: number | string;
  discount_amount: number | string;
  final_amount: number | string;
  status: string;
  assigned_at: string | null;
  fee_structures:
    | { name: string; payment_frequency: string; subject: string | null }
    | { name: string; payment_frequency: string; subject: string | null }[]
    | null;
}

interface InstallmentRow {
  id: string;
  fee_account_id: string;
  installment_number: number;
  amount_due: number | string;
  amount_paid: number | string;
  due_date: string;
  status: string;
}

interface PaymentRow {
  id: string;
  fee_account_id: string;
  amount: number | string;
  payment_method: string;
  payment_date: string;
  transaction_reference: string | null;
  status: string;
  remarks: string | null;
  payment_receipts:
    | {
        id: string;
        receipt_number: string;
        receipt_status: string;
      }
    | {
        id: string;
        receipt_number: string;
        receipt_status: string;
      }[]
    | null;
}

export default async function StudentFeesPage() {
  const data = await getStudentPortalData();
  const supabase = await createClient();

  if (!data.student) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Fees & Receipts"
          description="View your fee summary, installments, and official payment receipts."
        />
        <Card>
          <CardContent className="p-6">
            <EmptyState
              icon={IndianRupee}
              title="Student profile not linked"
              description="Link your enrollment code to view your assigned fee details and receipts."
            />
          </CardContent>
        </Card>
      </div>
    );
  }

  const today = new Date().toISOString().slice(0, 10);

  const [
    { data: accounts, error: accountsError },
    { data: payments, error: paymentsError },
    { data: settings, error: settingsError },
  ] = await Promise.all([
    supabase
      .from("student_fee_accounts")
      .select(
        `
        id,
        total_amount,
        discount_amount,
        final_amount,
        status,
        assigned_at,
        fee_structures ( name, payment_frequency, subject )
      `
      )
      .eq("student_id", data.student.id)
      .order("created_at", { ascending: false }),
    supabase
      .from("payments")
      .select(
        `
        id,
        fee_account_id,
        amount,
        payment_method,
        payment_date,
        transaction_reference,
        status,
        remarks,
        payment_receipts ( id, receipt_number, receipt_status )
      `
      )
      .eq("student_id", data.student.id)
      .order("payment_date", { ascending: false })
      .order("created_at", { ascending: false }),
    supabase
      .from("fee_settings")
      .select("default_payment_instructions")
      .eq("institute_id", data.institute.id)
      .maybeSingle(),
  ]);

  const accountList = (accounts ?? []) as unknown as FeeAccountRow[];
  const accountIds = accountList.map((a) => a.id);

  let installmentList: InstallmentRow[] = [];
  let installmentsError: { message: string } | null = null;
  if (accountIds.length > 0) {
    const instRes = await supabase
      .from("fee_installments")
      .select(
        "id, fee_account_id, installment_number, amount_due, amount_paid, due_date, status"
      )
      .in("fee_account_id", accountIds)
      .order("due_date", { ascending: true });
    installmentList = (instRes.data ?? []) as unknown as InstallmentRow[];
    installmentsError = instRes.error;
  }

  const paymentList = (payments ?? []) as unknown as PaymentRow[];
  const hasLoadError = Boolean(accountsError || installmentsError || paymentsError);

  const activeAccounts = accountList.filter((a) => a.status !== "cancelled");
  const totalAssigned = activeAccounts.reduce(
    (sum, a) => sum + Number(a.final_amount),
    0
  );
  const totalPaid = paymentList
    .filter((p) => p.status === "confirmed" || p.status === "corrected")
    .reduce((sum, p) => sum + Number(p.amount), 0);
  const outstandingBalance = Math.max(0, totalAssigned - totalPaid);

  const overdueInstallments = installmentList.filter(
    (i) => i.status !== "paid" && i.status !== "cancelled" && i.due_date < today
  );

  const paidByAccount = new Map<string, number>();
  for (const p of paymentList) {
    if (p.status === "confirmed" || p.status === "corrected") {
      paidByAccount.set(
        p.fee_account_id,
        (paidByAccount.get(p.fee_account_id) ?? 0) + Number(p.amount)
      );
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Fees & Receipts"
        description="Track your fee schedule, remaining balance, and download official PDF receipts."
      />

      {/* KPI Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card>
          <CardContent className="p-5">
            <p className="text-xs font-medium uppercase tracking-wider text-foreground-muted">
              Total Fee Assigned
            </p>
            <p className="mt-2 text-2xl font-bold text-foreground">
              {formatINR(totalAssigned)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-5">
            <p className="text-xs font-medium uppercase tracking-wider text-foreground-muted">
              Total Paid
            </p>
            <p className="mt-2 text-2xl font-bold text-forest tabular-nums">
              {hasLoadError ? "—" : formatINR(totalPaid)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-5">
            <p className="text-xs font-medium uppercase tracking-wider text-foreground-muted">
              Remaining Balance
            </p>
            <p
              className={`mt-2 text-2xl font-bold tabular-nums ${
                outstandingBalance > 0 ? "text-warning" : "text-forest"
              }`}
            >
              {hasLoadError ? "—" : formatINR(outstandingBalance)}
            </p>
            {overdueInstallments.length > 0 && (
              <p className="mt-1 text-xs text-danger flex items-center gap-1">
                <AlertCircle className="h-3.5 w-3.5" />
                {overdueInstallments.length} overdue installment
                {overdueInstallments.length > 1 ? "s" : ""}
              </p>
            )}
          </CardContent>
        </Card>
      </div>

      {hasLoadError && (
        <Alert variant="error" title="Unable to load fee details">
          Some fee records could not be loaded right now. Please refresh the
          page or contact the institute office.
        </Alert>
      )}

      {!settingsError && settings?.default_payment_instructions && (
        <Card className="border-forest/20 bg-forest-soft">
          <CardContent className="p-4 flex items-start gap-3">
            <Info className="h-5 w-5 text-forest shrink-0 mt-0.5" />
            <div className="text-sm text-foreground">
              <p className="font-medium text-foreground">Payment Instructions</p>
              <p className="mt-0.5 text-foreground-muted whitespace-pre-line">
                {settings.default_payment_instructions}
              </p>
            </div>
          </CardContent>
        </Card>
      )}

      {accountsError ? null : accountList.length === 0 ? (
        <Card>
          <CardContent className="p-6">
            <EmptyState
              icon={IndianRupee}
              title="No fee accounts assigned yet"
              description="Once the institute office assigns a fee structure to your enrollment, it will appear here."
            />
          </CardContent>
        </Card>
      ) : (
        <>
          {/* Assigned Fee Accounts */}
          <Card>
            <CardHeader>
              <CardTitle>Fee Accounts</CardTitle>
              <CardDescription>
                Your active and completed fee plans
              </CardDescription>
            </CardHeader>
            <CardContent className="divide-y divide-border p-0">
              {accountList.map((acc) => {
                const fs = Array.isArray(acc.fee_structures)
                  ? acc.fee_structures[0]
                  : acc.fee_structures;
                const finalAmt = Number(acc.final_amount);
                const accPaid = paidByAccount.get(acc.id) ?? 0;
                const accDue = Math.max(0, finalAmt - accPaid);

                return (
                  <div
                    key={acc.id}
                    className="p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                  >
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="font-semibold text-foreground">
                          {fs?.name ?? "Fee Account"}
                        </p>
                        {fs?.subject && (
                          <Badge variant="default">{fs.subject}</Badge>
                        )}
                        <Badge
                          variant={
                            acc.status === "paid"
                              ? "success"
                              : acc.status === "partially_paid"
                              ? "warning"
                              : "default"
                          }
                        >
                          {acc.status.replace("_", " ")}
                        </Badge>
                      </div>
                      <p className="mt-1 text-xs text-foreground-muted">
                        Total: {formatINR(Number(acc.total_amount))}
                        {Number(acc.discount_amount) > 0 &&
                          ` · Discount: ${formatINR(Number(acc.discount_amount))}`}
                        {` · Payable: ${formatINR(finalAmt)}`}
                      </p>
                    </div>
                    <div className="flex items-center gap-6 text-sm">
                      <div>
                        <span className="text-xs text-foreground-muted block">
                          Paid
                        </span>
                        <span className="font-semibold text-forest tabular-nums">
                          {formatINR(accPaid)}
                        </span>
                      </div>
                      <div>
                        <span className="text-xs text-foreground-muted block">
                          Balance
                        </span>
                        <span className="font-semibold text-foreground">
                          {formatINR(accDue)}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </CardContent>
          </Card>

          {/* Installment Schedule */}
          {installmentList.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <CalendarClock className="h-5 w-5 text-forest" />
                  Installment Schedule
                </CardTitle>
                <CardDescription>
                  Upcoming, paid, and overdue installment due dates
                </CardDescription>
              </CardHeader>
              <CardContent className="p-0 divide-y divide-border">
                {installmentList.map((inst) => {
                  const due = Number(inst.amount_due);
                  const paid = Number(inst.amount_paid);
                  const rem = Math.max(0, due - paid);
                  const isOverdue =
                    inst.status !== "paid" &&
                    inst.status !== "cancelled" &&
                    inst.due_date < today;

                  return (
                    <div
                      key={inst.id}
                      className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2"
                    >
                      <div className="flex items-center gap-3">
                        {inst.status === "paid" ? (
                          <CheckCircle2 className="h-4 w-4 text-forest shrink-0" />
                        ) : isOverdue ? (
                          <AlertCircle className="h-4 w-4 text-danger shrink-0" />
                        ) : (
                          <CalendarClock className="h-4 w-4 text-foreground-muted shrink-0" />
                        )}
                        <div>
                          <p className="text-sm font-medium text-foreground">
                            {`Installment #${inst.installment_number}`}
                          </p>
                          <p className="text-xs text-foreground-muted">
                            Due date: {formatDateIST(inst.due_date)}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-4 text-sm">
                        <div className="text-right">
                          <span className="font-medium text-foreground">
                            {formatINR(due)}
                          </span>
                          {rem > 0 && paid > 0 && (
                            <span className="block text-xs text-foreground-muted">
                              Remaining: {formatINR(rem)}
                            </span>
                          )}
                        </div>
                        <Badge
                          variant={
                            inst.status === "paid"
                              ? "success"
                              : isOverdue
                              ? "danger"
                              : inst.status === "partial"
                              ? "warning"
                              : "default"
                          }
                        >
                          {isOverdue ? "Overdue" : inst.status}
                        </Badge>
                      </div>
                    </div>
                  );
                })}
              </CardContent>
            </Card>
          )}

          {/* Payment History & Receipts */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Receipt className="h-5 w-5 text-forest" />
                Payment History &amp; Receipts
              </CardTitle>
              <CardDescription>
                Download official PDF receipts for your recorded payments
              </CardDescription>
            </CardHeader>
            <CardContent className="p-0 divide-y divide-border">
              {paymentList.length === 0 ? (
                <p className="p-5 text-sm text-foreground-muted">
                  No payments have been recorded yet.
                </p>
              ) : (
                paymentList.map((pmt) => {
                  const receipt = Array.isArray(pmt.payment_receipts)
                    ? pmt.payment_receipts[0]
                    : pmt.payment_receipts;
                  const methodLabel =
                    PAYMENT_METHOD_LABELS[pmt.payment_method as PaymentMethod] ??
                    pmt.payment_method;

                  return (
                    <div
                      key={pmt.id}
                      className="p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                    >
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-semibold text-foreground">
                            {formatINR(Number(pmt.amount))}
                          </span>
                          <Badge
                            variant={
                              pmt.status === "confirmed"
                                ? "success"
                                : pmt.status === "reversed"
                                ? "danger"
                                : "warning"
                            }
                          >
                            {pmt.status}
                          </Badge>
                          <span className="text-xs text-foreground-muted">
                            {methodLabel}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-foreground-muted">
                          Date: {formatDateIST(pmt.payment_date)}
                          {receipt?.receipt_number &&
                            ` · Receipt: ${receipt.receipt_number}`}
                          {pmt.transaction_reference &&
                            ` · Ref: ${pmt.transaction_reference}`}
                        </p>
                      </div>

                      {receipt && pmt.status !== "reversed" && (
                        <a
                          href={`/api/fees/receipts/${pmt.id}/pdf`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-medium text-foreground hover:bg-surface-muted transition-colors self-start sm:self-auto"
                        >
                          <Download className="h-3.5 w-3.5 text-forest" />
                          Download Receipt PDF
                        </a>
                      )}
                    </div>
                  );
                })
              )}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
