"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Download, IndianRupee, RotateCcw } from "lucide-react";
import {
  correctStudentPaymentAction,
  recordStudentPaymentAction,
} from "@/lib/actions/fees";
import { formatINR } from "@/lib/fees/currency";
import {
  PAYMENT_METHODS,
  PAYMENT_METHOD_LABELS,
  type PaymentMethod,
} from "@/lib/validations/fees";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Alert } from "@/components/ui/alert";

export interface PayableAccountOption {
  id: string;
  student_name: string;
  student_code: string;
  fee_name: string;
  final_amount: number;
  total_paid: number;
  outstanding: number;
  installments: {
    id: string;
    installment_number: number;
    amount_due: number;
    amount_paid: number;
    due_date: string;
    status: string;
  }[];
}

export interface PaymentHistoryItem {
  id: string;
  student_name: string;
  student_code: string;
  fee_name: string;
  amount: number;
  payment_method: PaymentMethod;
  transaction_reference: string | null;
  payment_date: string;
  status: "confirmed" | "reversed" | "corrected";
  remarks: string | null;
  receipt_number: string | null;
}

interface PaymentRecorderProps {
  accounts: PayableAccountOption[];
  payments: PaymentHistoryItem[];
  initialAccountId?: string;
}

function createIdempotencyKey(): string {
  return typeof crypto !== "undefined" && crypto.randomUUID
    ? crypto.randomUUID()
    : `pay_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

function getTodayIstDate(): string {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Kolkata",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

export function PaymentRecorder({
  accounts,
  payments,
  initialAccountId = "",
}: PaymentRecorderProps) {
  const router = useRouter();
  const submittingRef = React.useRef(false);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [success, setSuccess] = React.useState<{
    message: string;
    paymentId?: string;
  } | null>(null);

  const [accountId, setAccountId] = React.useState(
    initialAccountId || accounts[0]?.id || ""
  );
  const [installmentId, setInstallmentId] = React.useState("");
  const [amount, setAmount] = React.useState<string>(() => {
    const acc = accounts.find((a) => a.id === (initialAccountId || accounts[0]?.id));
    return acc && acc.outstanding > 0 ? String(acc.outstanding) : "";
  });
  const [paymentMethod, setPaymentMethod] = React.useState<PaymentMethod>("cash");
  const [paymentDate, setPaymentDate] = React.useState(() => getTodayIstDate());
  const [reference, setReference] = React.useState("");
  const [remarks, setRemarks] = React.useState("");
  const [allowAdvance, setAllowAdvance] = React.useState(false);
  const [idempotencyKey, setIdempotencyKey] = React.useState(() =>
    createIdempotencyKey()
  );

  // Correction modal state
  const [correctingId, setCorrectingId] = React.useState<string | null>(null);
  const [corrAction, setCorrAction] = React.useState<"correct" | "reverse">(
    "correct"
  );
  const [corrAmount, setCorrAmount] = React.useState<number>(0);
  const [corrReason, setCorrReason] = React.useState("");

  const selectedAccount = accounts.find((a) => a.id === accountId);

  function handleAccountChange(nextId: string) {
    setAccountId(nextId);
    setInstallmentId("");
    const acc = accounts.find((a) => a.id === nextId);
    setAmount(acc && acc.outstanding > 0 ? String(acc.outstanding) : "");
    setAllowAdvance(false);
    setError(null);
    setIdempotencyKey(createIdempotencyKey());
  }

  function handleInstallmentChange(nextInstId: string) {
    setInstallmentId(nextInstId);
    if (!nextInstId && selectedAccount) {
      setAmount(
        selectedAccount.outstanding > 0 ? String(selectedAccount.outstanding) : ""
      );
      setIdempotencyKey(createIdempotencyKey());
      return;
    }
    const inst = selectedAccount?.installments.find((i) => i.id === nextInstId);
    if (inst) {
      const rem = Math.max(inst.amount_due - inst.amount_paid, 0);
      setAmount(rem > 0 ? String(rem) : "");
    }
    setIdempotencyKey(createIdempotencyKey());
  }

  const parsedAmount = Number(amount);
  const isAmountValid = Number.isFinite(parsedAmount) && parsedAmount > 0;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submittingRef.current || busy || !accountId) return;
    if (!isAmountValid) {
      setError("Enter a payment amount greater than zero.");
      return;
    }

    submittingRef.current = true;
    setBusy(true);
    setError(null);
    setSuccess(null);

    try {
      const res = await recordStudentPaymentAction({
        feeAccountId: accountId,
        amount: parsedAmount,
        paymentMethod,
        paymentDate,
        transactionReference: reference,
        remarks,
        installmentId,
        allowAdvance,
        idempotencyKey,
      });

      if (!res.success || !res.data) {
        // Preserve idempotencyKey so retries cannot create a duplicate payment.
        setError(res.error ?? "Failed to record payment. You can safely retry.");
        return;
      }

      setSuccess({
        message: res.data.idempotentReplay
          ? `Payment already recorded! Existing Receipt ${res.data.receiptNumber} retrieved (no duplicate created).`
          : `Payment recorded! Receipt ${res.data.receiptNumber} generated automatically.`,
        paymentId: res.data.paymentId,
      });

      // Reset form fields and mint a fresh idempotencyKey ONLY after confirmed success.
      setAmount("");
      setInstallmentId("");
      setReference("");
      setRemarks("");
      setAllowAdvance(false);
      setIdempotencyKey(createIdempotencyKey());
      router.refresh();
    } catch (err) {
      // Preserve idempotencyKey on network/unexpected failures so retry is safe.
      setError(
        err instanceof Error
          ? `${err.message} — Your payment key was preserved so retrying is safe.`
          : "Network error while recording payment. You can safely retry."
      );
    } finally {
      submittingRef.current = false;
      setBusy(false);
    }
  }

  async function handleCorrection(paymentId: string) {
    setBusy(true);
    setError(null);
    setSuccess(null);

    const res = await correctStudentPaymentAction({
      paymentId,
      action: corrAction,
      newAmount: corrAction === "correct" ? corrAmount : undefined,
      reason: corrReason,
    });

    setBusy(false);
    if (!res.success) {
      setError(res.error ?? "Failed to apply correction.");
      return;
    }

    setCorrectingId(null);
    setCorrReason("");
    setSuccess({
      message:
        corrAction === "reverse"
          ? "Payment reversed and logged to financial audit trail."
          : "Payment corrected and balances recalculated.",
    });
    router.refresh();
  }

  return (
    <div className="space-y-6">
      {error && <Alert variant="error">{error}</Alert>}
      {success && (
        <Alert variant="success">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="flex items-center gap-1.5">
              <CheckCircle2 className="h-4 w-4" />
              {success.message}
            </span>
            {success.paymentId && (
              <a
                href={`/api/fees/receipts/${success.paymentId}/pdf`}
                className="inline-flex items-center gap-1 font-semibold underline"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Download Receipt PDF</span>
              </a>
            )}
          </div>
        </Alert>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <IndianRupee className="h-4 w-4 text-forest" />
            <span>Record Manual Payment (Admin Only)</span>
          </CardTitle>
          <CardDescription>
            Supports full, partial, multi-installment, and authorized advance payments with automatic PDF receipt numbering.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {accounts.length === 0 ? (
            <p className="text-sm text-foreground-muted">
              No active student fee accounts found. Assign a fee structure first.
            </p>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold">
                    Student &amp; Fee Account *
                  </label>
                  <select
                    required
                    value={accountId}
                    onChange={(e) => handleAccountChange(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg bg-surface text-sm border border-border-strong"
                  >
                    {accounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.student_name} ({a.student_code}) — {a.fee_name} [Due:{" "}
                        {formatINR(a.outstanding)}]
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold">
                    Installment (Optional — defaults to FIFO oldest unpaid)
                  </label>
                  <select
                    value={installmentId}
                    onChange={(e) => handleInstallmentChange(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg bg-surface text-sm border border-border-strong"
                  >
                    <option value="">
                      Auto-allocate across unpaid installments (Full/Partial)
                    </option>
                    {(selectedAccount?.installments ?? [])
                      .filter((i) => i.status !== "paid" && i.status !== "cancelled")
                      .map((i) => (
                        <option key={i.id} value={i.id}>
                          Installment #{i.installment_number} — Balance{" "}
                          {formatINR(Math.max(i.amount_due - i.amount_paid, 0))}{" "}
                          (Due {i.due_date})
                        </option>
                      ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold">
                    Amount Received (INR) *
                  </label>
                  <input
                    type="number"
                    min={0.01}
                    step="0.01"
                    required
                    disabled={busy}
                    value={amount}
                    placeholder="Enter amount received"
                    onChange={(e) => setAmount(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg bg-surface text-sm border border-border-strong tabular-nums"
                  />
                  {selectedAccount && (
                    <p className="text-[11px] text-foreground-muted">
                      Current Outstanding Balance:{" "}
                      <strong>{formatINR(selectedAccount.outstanding)}</strong>
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold">Payment Date *</label>
                  <input
                    type="date"
                    required
                    value={paymentDate}
                    onChange={(e) => setPaymentDate(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg bg-surface text-sm border border-border-strong"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold">Payment Method *</label>
                  <select
                    value={paymentMethod}
                    onChange={(e) =>
                      setPaymentMethod(e.target.value as PaymentMethod)
                    }
                    className="w-full h-10 px-3 rounded-lg bg-surface text-sm border border-border-strong"
                  >
                    {PAYMENT_METHODS.map((m) => (
                      <option key={m} value={m}>
                        {PAYMENT_METHOD_LABELS[m]}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold">
                    Transaction / Cheque / UPI Reference
                  </label>
                  <input
                    type="text"
                    value={reference}
                    onChange={(e) => setReference(e.target.value)}
                    placeholder="e.g., UTR / UPI Ref / Cheque No."
                    className="w-full h-10 px-3 rounded-lg bg-surface text-sm border border-border-strong"
                  />
                </div>

                <div className="md:col-span-2 space-y-1.5">
                  <label className="text-xs font-semibold">Remarks</label>
                  <input
                    type="text"
                    value={remarks}
                    onChange={(e) => setRemarks(e.target.value)}
                    placeholder="Optional payment note..."
                    className="w-full h-10 px-3 rounded-lg bg-surface text-sm border border-border-strong"
                  />
                </div>
              </div>

              <label className="inline-flex items-center gap-2 text-xs text-foreground-secondary cursor-pointer">
                <input
                  type="checkbox"
                  checked={allowAdvance}
                  onChange={(e) => setAllowAdvance(e.target.checked)}
                  className="h-4 w-4 accent-forest"
                />
                <span>Allow advance payment exceeding current outstanding balance</span>
              </label>

              <div className="flex justify-end">
                <Button
                  type="submit"
                  isLoading={busy}
                  disabled={busy || !accountId || !isAmountValid}
                >
                  Record Payment &amp; Generate Receipt
                </Button>
              </div>
            </form>
          )}
        </CardContent>
      </Card>

      {/* Payment History & Controlled Corrections */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            Payment Ledger &amp; Controlled Corrections ({payments.length})
          </CardTitle>
          <CardDescription>
            Historical transactions are immutable; corrections and reversals require an audit reason
          </CardDescription>
        </CardHeader>
        <CardContent className="p-0 divide-y divide-border">
          {payments.length === 0 ? (
            <p className="p-6 text-sm text-foreground-muted">
              No payments recorded yet.
            </p>
          ) : (
            payments.map((p) => (
              <div key={p.id} className="p-4 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-foreground">
                      {p.student_name}{" "}
                      <span className="font-mono text-xs text-foreground-muted">
                        ({p.student_code})
                      </span>
                    </p>
                    <p className="text-xs text-foreground-muted">
                      {p.fee_name} • {PAYMENT_METHOD_LABELS[p.payment_method]} •{" "}
                      {p.payment_date}
                      {p.receipt_number ? ` • Receipt ${p.receipt_number}` : ""}
                    </p>
                    {p.remarks && (
                      <p className="text-xs text-foreground-secondary mt-0.5">
                        {p.remarks}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold tabular-nums">
                      {formatINR(p.amount)}
                    </span>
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
                    {p.status !== "reversed" && (
                      <>
                        <a
                          href={`/api/fees/receipts/${p.id}/pdf`}
                          className="inline-flex items-center gap-1 h-8 px-2.5 rounded border border-border-strong text-xs font-medium hover:bg-surface-muted"
                        >
                          <Download className="h-3.5 w-3.5" />
                          <span>PDF</span>
                        </a>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setCorrectingId(correctingId === p.id ? null : p.id);
                            setCorrAmount(p.amount);
                            setCorrAction("correct");
                            setCorrReason("");
                          }}
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          <span>Correct / Reverse</span>
                        </Button>
                      </>
                    )}
                  </div>
                </div>

                {correctingId === p.id && (
                  <div className="p-3 rounded-lg bg-surface-muted/60 border border-border grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
                    <div>
                      <label className="text-xs font-semibold block mb-1">
                        Action
                      </label>
                      <select
                        value={corrAction}
                        onChange={(e) =>
                          setCorrAction(e.target.value as "correct" | "reverse")
                        }
                        className="w-full h-9 px-2.5 rounded border border-border-strong bg-surface text-xs"
                      >
                        <option value="correct">Correct Amount</option>
                        <option value="reverse">Reverse / Cancel</option>
                      </select>
                    </div>
                    {corrAction === "correct" && (
                      <div>
                        <label className="text-xs font-semibold block mb-1">
                          Corrected Amount
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          value={corrAmount}
                          onChange={(e) => setCorrAmount(Number(e.target.value))}
                          className="w-full h-9 px-2.5 rounded border border-border-strong bg-surface text-sm"
                        />
                      </div>
                    )}
                    <div
                      className={
                        corrAction === "correct" ? "sm:col-span-1" : "sm:col-span-2"
                      }
                    >
                      <label className="text-xs font-semibold block mb-1">
                        Audit Reason *
                      </label>
                      <input
                        type="text"
                        value={corrReason}
                        onChange={(e) => setCorrReason(e.target.value)}
                        placeholder="Required audit reason..."
                        className="w-full h-9 px-2.5 rounded border border-border-strong bg-surface text-sm"
                      />
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      isLoading={busy}
                      onClick={() => handleCorrection(p.id)}
                    >
                      Apply Correction
                    </Button>
                  </div>
                )}
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}
