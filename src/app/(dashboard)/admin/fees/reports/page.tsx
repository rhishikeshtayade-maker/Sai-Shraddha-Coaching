import type { Metadata } from "next";
import { Download } from "lucide-react";
import { requireAdminWithInstitute } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { formatINR } from "@/lib/fees/currency";
import { formatClassLabel } from "@/lib/validations/class";
import {
  PAYMENT_METHODS,
  PAYMENT_METHOD_LABELS,
  type PaymentMethod,
} from "@/lib/validations/fees";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { FeesNav } from "@/components/fees/fees-nav";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Fee Collection Reports",
};

interface AdminFeeReportsPageProps {
  searchParams: Promise<{ from?: string; to?: string }>;
}

export default async function AdminFeeReportsPage({
  searchParams,
}: AdminFeeReportsPageProps) {
  const ctx = await requireAdminWithInstitute();
  const supabase = await createClient();
  const params = await searchParams;
  const from = (params.from ?? "").trim();
  const to = (params.to ?? "").trim();

  let payQuery = supabase
    .from("payments")
    .select(
      `
      id,
      fee_account_id,
      amount,
      payment_method,
      payment_date,
      status
    `
    )
    .eq("institute_id", ctx.institute.id)
    .in("status", ["confirmed", "corrected"])
    .order("payment_date", { ascending: false });

  if (/^\d{4}-\d{2}-\d{2}$/.test(from)) payQuery = payQuery.gte("payment_date", from);
  if (/^\d{4}-\d{2}-\d{2}$/.test(to)) payQuery = payQuery.lte("payment_date", to);

  const [
    { data: paymentRows },
    { data: accountRows },
    { data: batchEnrollRows },
  ] = await Promise.all([
    payQuery,
    supabase
      .from("student_fee_accounts")
      .select(
        `
        id,
        student_id,
        final_amount,
        status,
        fee_structures ( class_id, classes ( name, board, section ) )
      `
      )
      .eq("institute_id", ctx.institute.id)
      .neq("status", "cancelled"),
    supabase
      .from("batch_students")
      .select("student_id, batches ( id, name )")
      .eq("institute_id", ctx.institute.id)
      .eq("status", "active"),
  ]);

  const payments = paymentRows ?? [];
  const accounts = accountRows ?? [];

  // 1. Payment Method Breakdown
  const byMethod = new Map<PaymentMethod, number>();
  for (const m of PAYMENT_METHODS) byMethod.set(m, 0);
  for (const p of payments) {
    const m = p.payment_method as PaymentMethod;
    byMethod.set(m, (byMethod.get(m) ?? 0) + Number(p.amount));
  }

  // 2. Daily & Monthly Collection
  const byDay = new Map<string, { count: number; total: number }>();
  const byMonth = new Map<string, { count: number; total: number }>();
  for (const p of payments) {
    const d = String(p.payment_date);
    const m = d.slice(0, 7);
    const dayCur = byDay.get(d) ?? { count: 0, total: 0 };
    dayCur.count += 1;
    dayCur.total += Number(p.amount);
    byDay.set(d, dayCur);

    const monCur = byMonth.get(m) ?? { count: 0, total: 0 };
    monCur.count += 1;
    monCur.total += Number(p.amount);
    byMonth.set(m, monCur);
  }

  // 3. Paid by Account
  const paidByAcc = new Map<string, number>();
  for (const p of payments) {
    paidByAcc.set(
      p.fee_account_id,
      (paidByAcc.get(p.fee_account_id) ?? 0) + Number(p.amount)
    );
  }

  // 4. Class-wise Report
  const byClass = new Map<
    string,
    { name: string; students: Set<string>; assigned: number; collected: number }
  >();
  for (const a of accounts) {
    const fs = Array.isArray(a.fee_structures)
      ? a.fee_structures[0]
      : a.fee_structures;
    const cls = fs?.classes
      ? Array.isArray(fs.classes)
        ? fs.classes[0]
        : fs.classes
      : null;
    const clsKey = fs?.class_id ?? "unassigned";
    const clsName = cls
      ? formatClassLabel(cls)
      : "Unassigned";

    const cur = byClass.get(clsKey) ?? {
      name: clsName,
      students: new Set<string>(),
      assigned: 0,
      collected: 0,
    };
    if (a.student_id) cur.students.add(a.student_id);
    cur.assigned += Number(a.final_amount);
    cur.collected += paidByAcc.get(a.id) ?? 0;
    byClass.set(clsKey, cur);
  }

  // 5. Batch-wise Report
  const studentBatches = new Map<string, { id: string; name: string }[]>();
  for (const be of batchEnrollRows ?? []) {
    const b = Array.isArray(be.batches) ? be.batches[0] : be.batches;
    if (!b) continue;
    const arr = studentBatches.get(be.student_id) ?? [];
    arr.push({ id: b.id, name: b.name });
    studentBatches.set(be.student_id, arr);
  }

  const byBatch = new Map<
    string,
    { name: string; students: Set<string>; assigned: number; collected: number }
  >();
  for (const a of accounts) {
    if (!a.student_id) continue;
    const bs = studentBatches.get(a.student_id) ?? [];
    for (const b of bs) {
      const cur = byBatch.get(b.id) ?? {
        name: b.name,
        students: new Set<string>(),
        assigned: 0,
        collected: 0,
      };
      cur.students.add(a.student_id);
      cur.assigned += Number(a.final_amount);
      cur.collected += paidByAcc.get(a.id) ?? 0;
      byBatch.set(b.id, cur);
    }
  }

  const exportUrl = `/api/fees/reports/export?${new URLSearchParams({
    ...(from ? { from } : {}),
    ...(to ? { to } : {}),
  }).toString()}`;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Collection Reports"
        description="Daily, monthly, class-wise, batch-wise, and payment method collection summaries."
        actions={
          <a
            href={exportUrl}
            download
            className="inline-flex items-center gap-2 h-10 px-4 rounded-lg bg-forest text-white text-sm font-medium hover:bg-forest-hover transition-colors"
          >
            <Download className="h-4 w-4" />
            <span>Export CSV</span>
          </a>
        }
      />
      <FeesNav />

      {/* Date Range Filter */}
      <Card>
        <CardContent className="p-4">
          <form
            method="GET"
            action="/admin/fees/reports"
            className="flex flex-wrap items-end gap-3"
          >
            <div className="space-y-1">
              <label className="text-xs font-semibold">From Date</label>
              <input
                type="date"
                name="from"
                defaultValue={from}
                className="h-9 px-3 rounded-lg bg-surface text-sm border border-border-strong"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold">To Date</label>
              <input
                type="date"
                name="to"
                defaultValue={to}
                className="h-9 px-3 rounded-lg bg-surface text-sm border border-border-strong"
              />
            </div>
            <button
              type="submit"
              className="h-9 px-4 rounded-lg bg-forest text-white text-sm font-medium hover:bg-forest-hover cursor-pointer"
            >
              Apply Filter
            </button>
          </form>
        </CardContent>
      </Card>

      {/* Payment Method Breakdown */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {PAYMENT_METHODS.map((m) => (
          <Card key={m}>
            <CardContent className="p-4">
              <p className="text-xs text-foreground-muted">
                {PAYMENT_METHOD_LABELS[m]}
              </p>
              <p className="text-lg font-bold tabular-nums mt-1">
                {formatINR(byMethod.get(m) ?? 0)}
              </p>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Daily Collection */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Daily Collection</CardTitle>
            <CardDescription>Transactions &amp; totals by date</CardDescription>
          </CardHeader>
          <CardContent className="p-0 divide-y divide-border max-h-72 overflow-y-auto">
            {byDay.size === 0 ? (
              <p className="p-6 text-sm text-foreground-muted">
                No collections in range.
              </p>
            ) : (
              Array.from(byDay.entries()).map(([date, d]) => (
                <div
                  key={date}
                  className="px-5 py-3 flex items-center justify-between text-sm"
                >
                  <div>
                    <p className="font-semibold">{date}</p>
                    <p className="text-xs text-foreground-muted">
                      {d.count} transaction(s)
                    </p>
                  </div>
                  <span className="font-bold tabular-nums">
                    {formatINR(d.total)}
                  </span>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        {/* Monthly Collection */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Monthly Collection</CardTitle>
            <CardDescription>Transactions &amp; totals by month</CardDescription>
          </CardHeader>
          <CardContent className="p-0 divide-y divide-border max-h-72 overflow-y-auto">
            {byMonth.size === 0 ? (
              <p className="p-6 text-sm text-foreground-muted">
                No collections in range.
              </p>
            ) : (
              Array.from(byMonth.entries()).map(([month, m]) => (
                <div
                  key={month}
                  className="px-5 py-3 flex items-center justify-between text-sm"
                >
                  <div>
                    <p className="font-semibold">{month}</p>
                    <p className="text-xs text-foreground-muted">
                      {m.count} transaction(s)
                    </p>
                  </div>
                  <span className="font-bold tabular-nums">
                    {formatINR(m.total)}
                  </span>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        {/* Class-wise Summary */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Class-wise Report</CardTitle>
          </CardHeader>
          <CardContent className="p-0 divide-y divide-border">
            {byClass.size === 0 ? (
              <p className="p-6 text-sm text-foreground-muted">No data yet.</p>
            ) : (
              Array.from(byClass.values()).map((c) => (
                <div
                  key={c.name}
                  className="px-5 py-3 flex items-center justify-between text-xs"
                >
                  <div>
                    <p className="text-sm font-semibold">{c.name}</p>
                    <p className="text-foreground-muted">
                      {c.students.size} student(s) • Assigned{" "}
                      {formatINR(c.assigned)}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-success font-bold">
                      {formatINR(c.collected)} collected
                    </p>
                    <p className="text-warning">
                      {formatINR(Math.max(c.assigned - c.collected, 0))} due
                    </p>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        {/* Batch-wise Summary */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Batch-wise Report</CardTitle>
          </CardHeader>
          <CardContent className="p-0 divide-y divide-border">
            {byBatch.size === 0 ? (
              <p className="p-6 text-sm text-foreground-muted">No data yet.</p>
            ) : (
              Array.from(byBatch.values()).map((b) => (
                <div
                  key={b.name}
                  className="px-5 py-3 flex items-center justify-between text-xs"
                >
                  <div>
                    <p className="text-sm font-semibold">{b.name}</p>
                    <p className="text-foreground-muted">
                      {b.students.size} student(s) • Assigned{" "}
                      {formatINR(b.assigned)}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-success font-bold">
                      {formatINR(b.collected)} collected
                    </p>
                    <p className="text-warning">
                      {formatINR(Math.max(b.assigned - b.collected, 0))} due
                    </p>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
