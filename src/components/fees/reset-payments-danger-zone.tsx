"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useModalAccessibility } from "@/lib/hooks/use-modal-accessibility";
import { AlertTriangle, Download, RotateCcw, X } from "lucide-react";
import { resetAllPaymentRecordsAction } from "@/lib/actions/fees";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

interface ResetPaymentsDangerZoneProps {
  paymentCount: number;
  instituteName: string;
}

const CONFIRMATION_PHRASE = "RESET ALL PAYMENTS";

export function ResetPaymentsDangerZone({
  paymentCount,
  instituteName,
}: ResetPaymentsDangerZoneProps) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [confirmationText, setConfirmationText] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [successMessage, setSuccessMessage] = React.useState<string | null>(
    null
  );

  const canConfirm =
    confirmationText.trim() === CONFIRMATION_PHRASE && !submitting;

  const dialogRef = React.useRef<HTMLDivElement>(null);
  const titleId = React.useId();

  const closeModal = React.useCallback(() => {
    if (submitting) return;
    setOpen(false);
    setConfirmationText("");
    setError(null);
  }, [submitting]);

  useModalAccessibility({
    open,
    onClose: closeModal,
    disabled: submitting,
    containerRef: dialogRef,
  });

  function openModal() {
    setConfirmationText("");
    setError(null);
    setOpen(true);
  }

  async function handleConfirmReset(e: React.FormEvent) {
    e.preventDefault();
    if (!canConfirm) return;

    setSubmitting(true);
    setError(null);
    setSuccessMessage(null);

    try {
      const res = await resetAllPaymentRecordsAction({
        confirmationText: CONFIRMATION_PHRASE,
      });

      if (!res.success) {
        setError(res.error ?? "Failed to reset payment records.");
        return;
      }

      const deletedPayments = res.data?.deletedPayments ?? 0;
      const deletedReceipts = res.data?.deletedReceipts ?? 0;
      setOpen(false);
      setConfirmationText("");
      setSuccessMessage(
        `Reset complete: ${deletedPayments} payment record(s) and ${deletedReceipts} receipt(s) cleared. Fee structures, student records, and audit logs remain intact.`
      );
      router.refresh();
    } catch {
      setError("An unexpected error occurred while resetting payment records.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <Card className="border-danger/30">
        <CardHeader>
          <div className="flex items-center gap-2 text-danger">
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <CardTitle className="text-danger">Danger Zone</CardTitle>
          </div>
          <CardDescription>
            Administrative reset for {instituteName}. This section is isolated
            from regular fee collection workflows.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="rounded-lg border border-border bg-surface-muted/60 p-4 text-sm space-y-2">
            <p className="font-medium text-foreground">
              Accounting &amp; Backup Guidance
            </p>
            <p className="text-foreground-muted">
              For real financial transactions, accounting errors should normally
              be handled using the{" "}
              <Link
                href="/admin/fees/payments"
                className="font-medium text-forest underline underline-offset-2 hover:text-forest-hover"
              >
                Correct / Reverse payment workflow
              </Link>{" "}
              rather than erasing payment history.
            </p>
            <p className="text-foreground-muted">
              We strongly recommend exporting a backup CSV report before
              proceeding.
            </p>
            <div className="pt-1">
              <a
                href="/api/fees/reports/export"
                className="inline-flex items-center gap-1.5 rounded-lg border border-border-strong bg-surface px-3 py-1.5 text-xs font-medium text-foreground hover:bg-surface-muted transition-colors"
              >
                <Download className="h-3.5 w-3.5 text-forest" />
                Export Payment Report (CSV)
              </a>
            </div>
          </div>

          {successMessage && (
            <div
              role="status"
              className="rounded-lg border border-success/30 bg-success-soft px-4 py-3 text-sm text-success"
            >
              {successMessage}
            </div>
          )}

          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 rounded-lg border border-danger/25 bg-danger-soft/30 p-4">
            <div className="space-y-1">
              <p className="text-sm font-semibold text-foreground">
                Reset All Payment Records
              </p>
              <p className="text-xs text-foreground-muted">
                Clears all{" "}
                <span className="font-semibold text-foreground">
                  {paymentCount}
                </span>{" "}
                payment transaction(s), allocations, and generated receipts for
                this institute and recalculates installment balances to ₹0 paid.
                Fee structures, students, attendance, and audit logs are
                preserved.
              </p>
            </div>

            <button
              type="button"
              onClick={openModal}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-danger px-3.5 py-2 text-xs font-semibold text-danger hover:bg-danger-soft transition-colors shrink-0 self-start sm:self-center cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Reset All Payment Records
            </button>
          </div>
        </CardContent>
      </Card>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby={titleId}
          onClick={(e) => {
            if (e.target === e.currentTarget && !submitting) closeModal();
          }}
        >
          <div
            ref={dialogRef}
            tabIndex={-1}
            className="w-full max-w-lg rounded-xl border border-border bg-surface shadow-xl outline-none"
          >
            <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
              <div className="flex items-center gap-2 text-danger">
                <AlertTriangle className="h-5 w-5 shrink-0" aria-hidden="true" />
                <h2
                  id={titleId}
                  className="text-base font-semibold text-foreground"
                >
                  Confirm Master Payment Reset
                </h2>
              </div>
              <button
                type="button"
                onClick={closeModal}
                disabled={submitting}
                aria-label="Close confirmation dialog"
                className="rounded-md p-1 text-foreground-muted hover:bg-surface-muted hover:text-foreground transition-colors"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmReset} className="p-5 space-y-4">
              <div className="rounded-lg border border-danger/30 bg-danger-soft/50 p-3.5 text-sm space-y-1.5">
                <p className="font-semibold text-danger">
                  Destructive &amp; Irreversible Action
                </p>
                <p className="text-foreground">
                  This will permanently delete{" "}
                  <span className="font-bold">{paymentCount}</span> payment
                  record(s), along with their allocations and receipts, for{" "}
                  <span className="font-semibold">{instituteName}</span>.
                </p>
                <p className="text-xs text-foreground-muted">
                  Installments and fee accounts will be recalculated to ₹0 paid.
                  Fee structures, student profiles, attendance, and financial
                  audit logs will NOT be deleted, and this reset event will be
                  recorded in the audit log.
                </p>
              </div>

              <div className="flex items-center justify-between gap-2 rounded-lg border border-border bg-surface-muted/50 px-3.5 py-2.5 text-xs text-foreground-muted">
                <span>Need a backup first?</span>
                <a
                  href="/api/fees/reports/export"
                  className="inline-flex items-center gap-1 font-medium text-forest hover:underline"
                >
                  <Download className="h-3.5 w-3.5" />
                  Export CSV Report
                </a>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="reset-payments-confirm-input"
                  className="block text-xs font-medium text-foreground"
                >
                  Type{" "}
                  <span className="font-mono font-semibold text-danger">
                    {CONFIRMATION_PHRASE}
                  </span>{" "}
                  to confirm:
                </label>
                <input
                  id="reset-payments-confirm-input"
                  type="text"
                  value={confirmationText}
                  onChange={(e) => setConfirmationText(e.target.value)}
                  placeholder={CONFIRMATION_PHRASE}
                  autoComplete="off"
                  disabled={submitting}
                  className="w-full rounded-lg border border-border-strong bg-surface px-3 py-2 text-sm text-foreground placeholder:text-foreground-muted/60 focus:border-danger focus:outline-none focus:ring-2 focus:ring-danger/20"
                />
              </div>

              {error && (
                <p
                  role="alert"
                  className="rounded-lg border border-danger/30 bg-danger-soft px-3 py-2 text-xs text-danger"
                >
                  {error}
                </p>
              )}

              <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={closeModal}
                  disabled={submitting}
                  className="rounded-lg border border-border-strong bg-surface px-4 py-2 text-xs font-medium text-foreground hover:bg-surface-muted transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!canConfirm}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-danger px-4 py-2 text-xs font-semibold text-white hover:bg-danger/90 disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  {submitting
                    ? "Resetting Payments..."
                    : "Confirm Reset All Payments"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
