import type { Metadata } from "next";
import Link from "next/link";
import { Search, IndianRupee } from "lucide-react";
import { requireAdminWithInstitute } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { formatINR } from "@/lib/fees/currency";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { FeesNav } from "@/components/fees/fees-nav";
import { SendFeeReminderButton } from "@/components/fees/send-fee-reminder-button";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Student Fee Accounts",
};

interface AdminFeeStudentsPageProps {
  searchParams: Promise<{ q?: string }>;
}

export default async function AdminFeeStudentsPage({
  searchParams,
}: AdminFeeStudentsPageProps) {
  const ctx = await requireAdminWithInstitute();
  const supabase = await createClient();
  const params = await searchParams;
  const q = (params.q ?? "").trim().toLowerCase();
  const today = new Date().toISOString().slice(0, 10);

  const [{ data: accountRows }, { data: instRows }, { data: paymentRows }] =
    await Promise.all([
      supabase
        .from("student_fee_accounts")
        .select(
          `
          id,
          student_id,
          student_label_snapshot,
          total_amount,
          discount_amount,
          final_amount,
          status,
          students ( id, student_code, full_name, class_grade ),
          fee_structures ( name )
        `
        )
        .eq("institute_id", ctx.institute.id)
        .order("created_at", { ascending: false }),
      supabase
        .from("fee_installments")
        .select("id, fee_account_id, installment_number, amount_due, amount_paid, due_date, status")
        .eq("institute_id", ctx.institute.id)
        .order("installment_number", { ascending: true }),
      supabase
        .from("payments")
        .select("fee_account_id, amount, status")
        .eq("institute_id", ctx.institute.id)
        .in("status", ["confirmed", "corrected"]),
    ]);

  const paidByAcc = new Map<string, number>();
  for (const p of paymentRows ?? []) {
    paidByAcc.set(
      p.fee_account_id,
      (paidByAcc.get(p.fee_account_id) ?? 0) + Number(p.amount)
    );
  }

  const instsByAcc = new Map<
    string,
    {
      installment_number: number;
      amount_due: number;
      amount_paid: number;
      due_date: string;
      status: string;
    }[]
  >();
  for (const inst of instRows ?? []) {
    const arr = instsByAcc.get(inst.fee_account_id) ?? [];
    arr.push({
      installment_number: inst.installment_number,
      amount_due: Number(inst.amount_due),
      amount_paid: Number(inst.amount_paid),
      due_date: inst.due_date,
      status: inst.status,
    });
    instsByAcc.set(inst.fee_account_id, arr);
  }

  const filtered = (accountRows ?? []).filter((a) => {
    if (!q) return true;
    const stu = Array.isArray(a.students) ? a.students[0] : a.students;
    const fs = Array.isArray(a.fee_structures)
      ? a.fee_structures[0]
      : a.fee_structures;
    const text = `${stu?.full_name ?? a.student_label_snapshot ?? ""} ${
      stu?.student_code ?? ""
    } ${stu?.class_grade ?? ""} ${fs?.name ?? ""}`.toLowerCase();
    return text.includes(q);
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Student Fee Accounts"
        description="Individual student fee balances, installments, and overdue amounts."
      />
      <FeesNav />

      <Card>
        <CardContent className="p-4">
          <form method="GET" action="/admin/fees/students" className="flex gap-3">
            <div className="relative flex-1">
              <Search className="h-4 w-4 text-foreground-muted absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                name="q"
                defaultValue={params.q ?? ""}
                placeholder="Search by student name, ID, class, or fee structure..."
                className="w-full h-10 pl-9 pr-3 rounded-lg bg-surface text-sm border border-border-strong"
              />
            </div>
            <button
              type="submit"
              className="h-10 px-4 rounded-lg bg-forest text-white text-sm font-medium hover:bg-forest-hover cursor-pointer"
            >
              Search
            </button>
          </form>
        </CardContent>
      </Card>

      {filtered.length === 0 ? (
        <Card>
          <CardContent className="p-6 text-sm text-foreground-muted">
            No student fee accounts found. Assign a fee structure first.
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          {filtered.map((acc) => {
            const stu = Array.isArray(acc.students)
              ? acc.students[0]
              : acc.students;
            const fs = Array.isArray(acc.fee_structures)
              ? acc.fee_structures[0]
              : acc.fee_structures;
            const paid = paidByAcc.get(acc.id) ?? 0;
            const outstanding = Math.max(Number(acc.final_amount) - paid, 0);
            const accInsts = instsByAcc.get(acc.id) ?? [];
            const overdue = accInsts
              .filter((i) => i.status !== "paid" && i.status !== "cancelled" && i.due_date < today)
              .reduce((s, i) => s + Math.max(i.amount_due - i.amount_paid, 0), 0);
            const upcoming = accInsts.find(
              (i) => i.status !== "paid" && i.status !== "cancelled"
            );

            return (
              <Card key={acc.id}>
                <CardContent className="p-5 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-base font-bold text-foreground">
                          {stu?.full_name ?? acc.student_label_snapshot ?? "Student"}
                        </p>
                        {stu?.student_code && (
                          <span className="font-mono text-xs text-foreground-muted">
                            {stu.student_code}
                          </span>
                        )}
                        <Badge
                          variant={
                            acc.status === "paid"
                              ? "success"
                              : acc.status === "partially_paid"
                              ? "warning"
                              : acc.status === "cancelled"
                              ? "default"
                              : "sage"
                          }
                        >
                          {acc.status.replace("_", " ")}
                        </Badge>
                      </div>
                      <p className="text-xs text-foreground-muted mt-0.5">
                        {fs?.name ?? "Fee"}
                        {stu?.class_grade ? ` • ${stu.class_grade}` : ""}
                      </p>
                    </div>

                    {outstanding > 0 && acc.status !== "cancelled" && (
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <SendFeeReminderButton feeAccountId={acc.id} />
                        <Link
                          href={`/admin/fees/payments?accountId=${acc.id}`}
                          className="inline-flex items-center justify-center gap-1.5 h-9 px-3.5 rounded-lg bg-forest text-white text-xs font-semibold hover:bg-forest-hover shrink-0"
                        >
                          <IndianRupee className="h-3.5 w-3.5" />
                          <span>Record Payment</span>
                        </Link>
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 text-xs">
                    <div className="p-2.5 rounded-lg bg-surface-muted/50 border border-border">
                      <p className="text-foreground-muted">Assigned Fee</p>
                      <p className="font-bold text-sm tabular-nums mt-0.5">
                        {formatINR(Number(acc.final_amount))}
                      </p>
                    </div>
                    <div className="p-2.5 rounded-lg bg-success-soft/50 border border-sage-border">
                      <p className="text-success">Total Paid</p>
                      <p className="font-bold text-sm text-success tabular-nums mt-0.5">
                        {formatINR(paid)}
                      </p>
                    </div>
                    <div className="p-2.5 rounded-lg bg-warning-soft/60 border border-border">
                      <p className="text-warning">Outstanding</p>
                      <p className="font-bold text-sm text-warning tabular-nums mt-0.5">
                        {formatINR(outstanding)}
                      </p>
                    </div>
                    <div className="p-2.5 rounded-lg bg-danger-soft/50 border border-border">
                      <p className="text-danger">Overdue</p>
                      <p className="font-bold text-sm text-danger tabular-nums mt-0.5">
                        {formatINR(overdue)}
                      </p>
                    </div>
                    <div className="p-2.5 rounded-lg bg-surface-muted/50 border border-border">
                      <p className="text-foreground-muted">Next Installment</p>
                      <p className="font-semibold text-xs mt-0.5">
                        {upcoming
                          ? `#${upcoming.installment_number} (${upcoming.due_date})`
                          : "All settled"}
                      </p>
                    </div>
                  </div>

                  {accInsts.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {accInsts.map((inst) => (
                        <div
                          key={inst.installment_number}
                          className="px-2.5 py-1.5 rounded-lg border border-border bg-surface text-[11px]"
                        >
                          <span className="font-semibold">
                            #{inst.installment_number}:
                          </span>{" "}
                          {formatINR(inst.amount_paid)} / {formatINR(inst.amount_due)}{" "}
                          <span className="text-foreground-muted">
                            (Due {inst.due_date})
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
