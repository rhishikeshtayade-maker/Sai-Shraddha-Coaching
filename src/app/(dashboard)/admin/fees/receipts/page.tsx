import type { Metadata } from "next";
import { requireAdminWithInstitute } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { formatINR } from "@/lib/fees/currency";
import {
  getPaginationMeta,
  getPaginationRange,
  parsePageParam,
} from "@/lib/pagination";
import { PAYMENT_METHOD_LABELS, type PaymentMethod } from "@/lib/validations/fees";
import { PageHeader } from "@/components/ui/page-header";
import { Alert } from "@/components/ui/alert";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { PaginationControls } from "@/components/ui/pagination-controls";
import { FeesNav } from "@/components/fees/fees-nav";
import { ReceiptActions } from "@/components/fees/receipt-actions";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Fee Receipts",
};

const RECEIPTS_PAGE_SIZE = 25;

interface AdminFeeReceiptsPageProps {
  searchParams: Promise<{ page?: string }>;
}

export default async function AdminFeeReceiptsPage({
  searchParams,
}: AdminFeeReceiptsPageProps) {
  const ctx = await requireAdminWithInstitute();
  const supabase = await createClient();
  const params = await searchParams;
  const requestedPage = parsePageParam(params.page);
  const { from, to } = getPaginationRange(requestedPage, RECEIPTS_PAGE_SIZE);

  const receiptSelect = `
    id,
    payment_id,
    receipt_number,
    receipt_status,
    previous_balance,
    remaining_balance,
    generated_at,
    payments!inner (
      amount,
      payment_method,
      payment_date,
      students ( full_name, student_code ),
      student_fee_accounts ( student_label_snapshot, fee_structures ( name ) )
    )
  `;

  const {
    data: initialReceiptRows,
    count: receiptCount,
    error: receiptsError,
  } = await supabase
    .from("payment_receipts")
    .select(receiptSelect, { count: "exact" })
    .eq("institute_id", ctx.institute.id)
    .order("generated_at", { ascending: false })
    .order("id", { ascending: false })
    .range(from, to);

  const pagination = getPaginationMeta(
    requestedPage,
    receiptCount ?? 0,
    RECEIPTS_PAGE_SIZE
  );

  let receiptRows = initialReceiptRows;
  let clampedError = null;
  if (!receiptsError && pagination.isOutOfRange) {
    const clamped = getPaginationRange(
      pagination.currentPage,
      RECEIPTS_PAGE_SIZE
    );
    const retry = await supabase
      .from("payment_receipts")
      .select(receiptSelect)
      .eq("institute_id", ctx.institute.id)
      .order("generated_at", { ascending: false })
      .order("id", { ascending: false })
      .range(clamped.from, clamped.to);
    receiptRows = retry.data;
    clampedError = retry.error;
  }

  const loadError = receiptsError || clampedError;
  const receipts = loadError ? [] : (receiptRows ?? []);

  function buildPageHref(page: number) {
    return page > 1
      ? `/admin/fees/receipts?page=${page}`
      : "/admin/fees/receipts";
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Payment Receipts"
        description="Download or regenerate official PDF receipts for recorded payments."
      />
      <FeesNav />

      {loadError && (
        <Alert variant="error" title="Unable to load receipts">
          Payment receipts could not be loaded right now. Please refresh the
          page or try again shortly.
        </Alert>
      )}

      {!loadError && (
        <>
          <Card>
            <CardContent className="p-0 divide-y divide-border">
              {receipts.length === 0 ? (
                <p className="p-6 text-sm text-foreground-muted">
                  No receipts generated yet. Receipts are created automatically
                  when payments are recorded.
                </p>
              ) : (
                receipts.map((r) => {
                  const p = Array.isArray(r.payments) ? r.payments[0] : r.payments;
                  const stu = p?.students
                    ? Array.isArray(p.students)
                      ? p.students[0]
                      : p.students
                    : null;
                  const acc = p?.student_fee_accounts
                    ? Array.isArray(p.student_fee_accounts)
                      ? p.student_fee_accounts[0]
                      : p.student_fee_accounts
                    : null;
                  const fs = acc?.fee_structures
                    ? Array.isArray(acc.fee_structures)
                      ? acc.fee_structures[0]
                      : acc.fee_structures
                    : null;

                  return (
                    <div
                      key={r.id}
                      className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-sm font-bold text-foreground">
                            {r.receipt_number}
                          </span>
                          <Badge
                            variant={
                              r.receipt_status === "void"
                                ? "danger"
                                : r.receipt_status === "regenerated"
                                ? "sage"
                                : "success"
                            }
                          >
                            {r.receipt_status}
                          </Badge>
                        </div>
                        <p className="text-xs text-foreground-muted mt-0.5">
                          {stu?.full_name ?? acc?.student_label_snapshot ?? "Student"}{" "}
                          ({stu?.student_code ?? "—"}) • {fs?.name ?? "Fee"} •{" "}
                          {formatINR(Number(p?.amount ?? 0))} via{" "}
                          {PAYMENT_METHOD_LABELS[
                            (p?.payment_method ?? "cash") as PaymentMethod
                          ]}{" "}
                          on {p?.payment_date ?? "—"}
                        </p>
                      </div>

                      <ReceiptActions
                        paymentId={r.payment_id}
                        isVoid={r.receipt_status === "void"}
                      />
                    </div>
                  );
                })
              )}
            </CardContent>
          </Card>

          <PaginationControls
            currentPage={pagination.currentPage}
            totalPages={pagination.totalPages}
            totalCount={pagination.totalCount}
            startItem={pagination.startItem}
            endItem={pagination.endItem}
            prevHref={buildPageHref(pagination.currentPage - 1)}
            nextHref={buildPageHref(pagination.currentPage + 1)}
            label="receipts"
          />
        </>
      )}
    </div>
  );
}
