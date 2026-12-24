import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, IndianRupee, Plus } from "lucide-react";
import { requireAdminWithInstitute } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { formatINR } from "@/lib/fees/currency";
import { PAYMENT_METHOD_LABELS, type PaymentMethod } from "@/lib/validations/fees";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { FeesNav } from "@/components/fees/fees-nav";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Fees & Payments",
};

export default async function AdminFeesDashboardPage() {
  const ctx = await requireAdminWithInstitute();
  const supabase = await createClient();

  const today = new Date().toISOString().slice(0, 10);
  const monthPrefix = today.slice(0, 7);

  const [
    { data: accountRows },
    { data: installmentRows },
    { data: paymentRows },
  ] = await Promise.all([
    supabase
      .from("student_fee_accounts")
      .select(
        `
        id,
        student_id,
        student_label_snapshot,
        final_amount,
        status,
        students ( full_name, student_code ),
        fee_structures ( name )
      `
      )
      .eq("institute_id", ctx.institute.id)
      .neq("status", "cancelled"),
    supabase
      .from("fee_installments")
      .select("id, fee_account_id, amount_due, amount_paid, due_date, status")
      .eq("institute_id", ctx.institute.id)
      .neq("status", "cancelled"),
    supabase
      .from("payments")
      .select(
        `
        id,
        fee_account_id,
        amount,
        payment_method,
        payment_date,
        status,
        students ( full_name, student_code ),
        student_fee_accounts ( student_label_snapshot ),
        payment_receipts ( receipt_number )
      `
      )
      .eq("institute_id", ctx.institute.id)
      .order("payment_date", { ascending: false })
      .order("created_at", { ascending: false }),
  ]);

  const accounts = accountRows ?? [];
  const installments = installmentRows ?? [];
  const payments = paymentRows ?? [];

  const confirmedPayments = payments.filter(
    (p) => p.status === "confirmed" || p.status === "corrected"
  );

  const totalAssigned = accounts.reduce(
    (sum, a) => sum + Number(a.final_amount),
    0
  );
  const totalCollected = confirmedPayments.reduce(
    (sum, p) => sum + Number(p.amount),
    0
  );
  const outstandingAmount = Math.max(totalAssigned - totalCollected, 0);

  const overdueAmount = installments
    .filter(
      (inst) =>
        inst.status !== "paid" &&
        inst.due_date < today &&
        Number(inst.amount_due) > Number(inst.amount_paid)
    )
    .reduce(
      (sum, inst) =>
        sum + Math.max(Number(inst.amount_due) - Number(inst.amount_paid), 0),
      0
    );

  const todayCollection = confirmedPayments
    .filter((p) => p.payment_date === today)
    .reduce((sum, p) => sum + Number(p.amount), 0);

  const monthCollection = confirmedPayments
    .filter((p) => String(p.payment_date).startsWith(monthPrefix))
    .reduce((sum, p) => sum + Number(p.amount), 0);

  // Per-student paid vs pending status
  const paidByAccount = new Map<string, number>();
  for (const p of confirmedPayments) {
    paidByAccount.set(
      p.fee_account_id,
      (paidByAccount.get(p.fee_account_id) ?? 0) + Number(p.amount)
    );
  }

  const fullyPaidStudents = new Set<string>();
  const pendingStudents = new Set<string>();
  for (const a of accounts) {
    if (!a.student_id) continue;
    const paid = paidByAccount.get(a.id) ?? 0;
    if (paid >= Number(a.final_amount)) {
      fullyPaidStudents.add(a.student_id);
    } else {
      pendingStudents.add(a.student_id);
    }
  }
  const fullyPaidOnlyCount = Array.from(fullyPaidStudents).filter(
    (sid) => !pendingStudents.has(sid)
  ).length;

  const recentTransactions = payments.slice(0, 8);
  const pendingAccounts = accounts
    .map((a) => {
      const paid = paidByAccount.get(a.id) ?? 0;
      const balance = Math.max(Number(a.final_amount) - paid, 0);
      return { ...a, paid, balance };
    })
    .filter((a) => a.balance > 0)
    .slice(0, 8);

  const kpis = [
    { label: "Total Fees Assigned", value: formatINR(totalAssigned) },
    { label: "Total Collected", value: formatINR(totalCollected), tone: "text-success" },
    { label: "Outstanding Amount", value: formatINR(outstandingAmount), tone: "text-warning" },
    { label: "Overdue Amount", value: formatINR(overdueAmount), tone: "text-danger" },
    { label: "Today's Collection", value: formatINR(todayCollection) },
    { label: "This Month's Collection", value: formatINR(monthCollection) },
    { label: "Fully Paid Students", value: String(fullyPaidOnlyCount) },
    { label: "Pending Fee Students", value: String(pendingStudents.size) },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Fees & Payments"
        description="Manage fee structures, student accounts, payment recording, PDF receipts, and collection reports."
        actions={
          <Link
            href="/admin/fees/payments"
            className="inline-flex items-center justify-center gap-2 h-10 px-4 rounded-lg bg-forest text-white text-sm font-medium hover:bg-forest-hover transition-colors w-full sm:w-auto"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Record Payment</span>
          </Link>
        }
      />

      <FeesNav />

      {/* 8 Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {kpis.map((k) => (
          <Card key={k.label}>
            <CardContent className="p-4">
              <p className="text-xs text-foreground-muted">{k.label}</p>
              <p
                className={`text-xl sm:text-2xl font-bold tabular-nums mt-1 ${
                  k.tone ?? "text-foreground"
                }`}
              >
                {k.value}
              </p>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Recent Transactions */}
        <Card className="lg:col-span-7">
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-base">Recent Transactions</CardTitle>
              <CardDescription>Latest recorded fee payments</CardDescription>
            </div>
            <Link
              href="/admin/fees/payments"
              className="text-xs font-semibold text-forest hover:underline inline-flex items-center gap-1"
            >
              <span>All Payments</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </CardHeader>
          <CardContent className="p-0 divide-y divide-border">
            {recentTransactions.length === 0 ? (
              <p className="p-6 text-sm text-foreground-muted">
                No payments recorded yet.
              </p>
            ) : (
              recentTransactions.map((p) => {
                const stu = Array.isArray(p.students) ? p.students[0] : p.students;
                const acc = Array.isArray(p.student_fee_accounts)
                  ? p.student_fee_accounts[0]
                  : p.student_fee_accounts;
                const rec = Array.isArray(p.payment_receipts)
                  ? p.payment_receipts[0]
                  : p.payment_receipts;

                return (
                  <div
                    key={p.id}
                    className="px-5 py-3.5 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-foreground truncate">
                        {stu?.full_name ?? acc?.student_label_snapshot ?? "Student"}
                      </p>
                      <p className="text-xs text-foreground-muted">
                        <span className="font-mono">
                          {rec?.receipt_number ?? "—"}
                        </span>{" "}
                        •{" "}
                        {PAYMENT_METHOD_LABELS[p.payment_method as PaymentMethod] ??
                          p.payment_method}{" "}
                        • {p.payment_date}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-sm font-bold tabular-nums text-foreground">
                        {formatINR(Number(p.amount))}
                      </p>
                      <Badge
                        variant={
                          p.status === "confirmed"
                            ? "success"
                            : p.status === "corrected"
                            ? "warning"
                            : "danger"
                        }
                      >
                        {p.status}
                      </Badge>
                    </div>
                  </div>
                );
              })
            )}
          </CardContent>
        </Card>

        {/* Outstanding Fees */}
        <Card className="lg:col-span-5">
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-base flex items-center gap-1.5">
                <IndianRupee className="h-4 w-4 text-forest" />
                <span>Outstanding Fees</span>
              </CardTitle>
              <CardDescription>Pending &amp; partial fee accounts</CardDescription>
            </div>
            <Link
              href="/admin/fees/students"
              className="text-xs font-semibold text-forest hover:underline inline-flex items-center gap-1"
            >
              <span>View All</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </CardHeader>
          <CardContent className="p-0 divide-y divide-border">
            {pendingAccounts.length === 0 ? (
              <p className="p-6 text-sm text-foreground-muted">
                No outstanding balances.
              </p>
            ) : (
              pendingAccounts.map((a) => {
                const stu = Array.isArray(a.students) ? a.students[0] : a.students;
                const fs = Array.isArray(a.fee_structures)
                  ? a.fee_structures[0]
                  : a.fee_structures;
                return (
                  <div
                    key={a.id}
                    className="px-5 py-3.5 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-foreground truncate">
                        {stu?.full_name ?? a.student_label_snapshot ?? "Student"}
                      </p>
                      <p className="text-xs text-foreground-muted truncate">
                        {fs?.name ?? "Fee"} • Paid {formatINR(a.paid)}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-sm font-bold text-warning tabular-nums">
                        {formatINR(a.balance)}
                      </p>
                      <Link
                        href={`/admin/fees/payments?accountId=${a.id}`}
                        className="text-[11px] font-semibold text-forest hover:underline"
                      >
                        Collect
                      </Link>
                    </div>
                  </div>
                );
              })
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
