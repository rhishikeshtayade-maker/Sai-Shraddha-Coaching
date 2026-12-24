"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { useModalAccessibility } from "@/lib/hooks/use-modal-accessibility";
import { AlertTriangle, Trash2, X } from "lucide-react";
import { deleteBatchAction } from "@/lib/actions/batches";

interface DeleteBatchButtonProps {
  batchId: string;
  batchName: string;
  classGrade: string;
  subjectName: string;
  enrolledCount: number;
  attendanceSessionCount: number;
}

export function DeleteBatchButton({
  batchId,
  batchName,
  classGrade,
  subjectName,
  enrolledCount,
  attendanceSessionCount,
}: DeleteBatchButtonProps) {
  const router = useRouter();
  const dialogRef = React.useRef<HTMLDivElement>(null);
  const titleId = React.useId();
  const [open, setOpen] = React.useState(false);
  const [confirmationName, setConfirmationName] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const canConfirm =
    confirmationName.trim() === batchName.trim() && !submitting;

  const closeDialog = React.useCallback(() => {
    if (submitting) return;
    setOpen(false);
    setConfirmationName("");
    setError(null);
  }, [submitting]);

  useModalAccessibility({
    open,
    onClose: closeDialog,
    disabled: submitting,
    containerRef: dialogRef,
  });

  function openDialog() {
    setConfirmationName("");
    setError(null);
    setOpen(true);
  }

  async function handleConfirmDelete(e: React.FormEvent) {
    e.preventDefault();
    if (!canConfirm) return;

    setSubmitting(true);
    setError(null);

    try {
      const res = await deleteBatchAction({
        batchId,
        confirmationName: confirmationName.trim(),
      });

      if (!res.success) {
        setError(res.error ?? "Failed to delete batch.");
        return;
      }

      setOpen(false);
      setConfirmationName("");
      const params = new URLSearchParams();
      params.set("deleted", batchName);
      if (res.data?.preservedAttendanceSessions) {
        params.set(
          "preservedAttendance",
          String(res.data.preservedAttendanceSessions)
        );
      }
      router.push(`/batches?${params.toString()}`);
      router.refresh();
    } catch {
      setError("An unexpected error occurred while deleting this batch.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={openDialog}
        aria-label={`Delete batch ${batchName}`}
        className="inline-flex items-center gap-1 text-xs font-medium text-danger hover:underline cursor-pointer"
      >
        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
        <span>Delete</span>
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 text-left"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby={titleId}
          onClick={(e) => {
            if (e.target === e.currentTarget && !submitting) closeDialog();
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
                  Delete Batch
                </h2>
              </div>
              <button
                type="button"
                onClick={closeDialog}
                disabled={submitting}
                aria-label="Close delete batch dialog"
                className="rounded-md p-1 text-foreground-muted hover:bg-surface-muted hover:text-foreground transition-colors"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmDelete} className="p-5 space-y-4">
              <div className="rounded-lg border border-border bg-surface-muted/60 p-3.5 text-sm space-y-1">
                <p className="font-semibold text-foreground">{batchName}</p>
                <p className="text-xs text-foreground-muted">
                  Class: <span className="font-medium text-foreground">{classGrade}</span>{" "}
                  • Subject:{" "}
                  <span className="font-medium text-foreground">{subjectName}</span>
                </p>
                <p className="text-xs text-foreground-muted">
                  Enrolled Students:{" "}
                  <span className="font-semibold text-foreground">
                    {enrolledCount}
                  </span>
                </p>
              </div>

              {enrolledCount > 0 && (
                <div className="rounded-lg border border-warning/30 bg-warning-soft/50 p-3 text-xs text-foreground space-y-1">
                  <p className="font-semibold text-warning">
                    {enrolledCount} enrolled student{enrolledCount > 1 ? "s" : ""} will be removed from this batch
                  </p>
                  <p className="text-foreground-muted">
                    Their active enrollment in this batch will end, while their
                    student profiles, accounts, academic class memberships, and
                    fee/payment records will remain intact.
                  </p>
                </div>
              )}

              {attendanceSessionCount > 0 && (
                <div className="rounded-lg border border-danger/30 bg-danger-soft/50 p-3 text-xs text-foreground space-y-1">
                  <p className="font-semibold text-danger">
                    Attendance History Warning ({attendanceSessionCount} session
                    {attendanceSessionCount > 1 ? "s" : ""})
                  </p>
                  <p className="text-foreground-muted">
                    This batch has existing attendance history. Deleting it
                    will archive/soft-delete the batch and unlink it from its
                    class while preserving all attendance, test, financial, and
                    audit records.
                  </p>
                </div>
              )}

              <div className="space-y-1.5">
                <label
                  htmlFor={`confirm-delete-batch-${batchId}`}
                  className="block text-xs font-medium text-foreground"
                >
                  Type{" "}
                  <span className="font-mono font-semibold text-danger">
                    {batchName}
                  </span>{" "}
                  to confirm:
                </label>
                <input
                  id={`confirm-delete-batch-${batchId}`}
                  type="text"
                  value={confirmationName}
                  onChange={(e) => setConfirmationName(e.target.value)}
                  placeholder={batchName}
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
                  onClick={closeDialog}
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
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  {submitting ? "Deleting..." : "Delete Batch"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
