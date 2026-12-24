"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { useModalAccessibility } from "@/lib/hooks/use-modal-accessibility";
import { AlertTriangle, Trash2, X } from "lucide-react";
import { deleteClassAction } from "@/lib/actions/classes";
import { formatClassLabel } from "@/lib/validations/class";

interface DeleteClassButtonProps {
  classId: string;
  className: string;
  board: string | null;
  section?: string | null;
  academicYear: string;
  batchCount: number;
  studentCount: number;
  attendanceCount: number;
  testCount: number;
  feeStructureCount: number;
}

export function DeleteClassButton({
  classId,
  className,
  board,
  section,
  academicYear,
  batchCount,
  studentCount,
  attendanceCount,
  testCount,
  feeStructureCount,
}: DeleteClassButtonProps) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [confirmationName, setConfirmationName] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const hasActiveBatches = batchCount > 0;
  const hasHistory =
    attendanceCount > 0 || testCount > 0 || feeStructureCount > 0;
  const canConfirm =
    !hasActiveBatches &&
    confirmationName.trim() === className.trim() &&
    !submitting;

  const dialogRef = React.useRef<HTMLDivElement>(null);
  const titleId = React.useId();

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
      const res = await deleteClassAction({
        classId,
        confirmationName: confirmationName.trim(),
      });

      if (!res.success) {
        setError(res.error ?? "Failed to delete class.");
        return;
      }

      setOpen(false);
      setConfirmationName("");
      const params = new URLSearchParams();
      params.set(
        "deleted",
        formatClassLabel({ name: className, board, section })
      );
      params.set("mode", res.data?.mode ?? "soft_delete");
      router.push(`/admin/classes?${params.toString()}`);
      router.refresh();
    } catch {
      setError("An unexpected error occurred while deleting this class.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={openDialog}
        aria-label={`Delete class ${className}`}
        className="h-9 px-3 inline-flex items-center justify-center gap-1.5 rounded-lg text-xs font-semibold border border-danger/40 text-danger hover:bg-danger-soft transition-colors shrink-0 cursor-pointer"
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
                  Delete Academic Class
                </h2>
              </div>
              <button
                type="button"
                onClick={closeDialog}
                disabled={submitting}
                aria-label="Close delete class dialog"
                className="rounded-md p-1 text-foreground-muted hover:bg-surface-muted hover:text-foreground transition-colors"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmDelete} className="p-5 space-y-4">
              <div className="rounded-lg border border-border bg-surface-muted/60 p-3.5 text-sm space-y-1">
                <p className="font-semibold text-foreground">
                  {formatClassLabel({ name: className, board, section })}
                </p>
                <p className="text-xs text-foreground-muted">
                  Academic Year:{" "}
                  <span className="font-medium text-foreground">
                    {academicYear}
                  </span>
                </p>
                <p className="text-xs text-foreground-muted">
                  Associated Active Batches:{" "}
                  <span className="font-semibold text-foreground">
                    {batchCount}
                  </span>{" "}
                  • Enrolled Students:{" "}
                  <span className="font-semibold text-foreground">
                    {studentCount}
                  </span>
                </p>
              </div>

              {hasActiveBatches && (
                <div className="rounded-lg border border-danger/30 bg-danger-soft/50 p-3 text-xs text-foreground space-y-1">
                  <p className="font-semibold text-danger">
                    Deletion Blocked: {batchCount} Active Batch
                    {batchCount > 1 ? "es" : ""} Found
                  </p>
                  <p className="text-foreground-muted">
                    This class still has active batches linked to it. Please
                    archive, reassign, or delete those batches before deleting
                    this class.
                  </p>
                </div>
              )}

              {!hasActiveBatches && studentCount > 0 && (
                <div className="rounded-lg border border-warning/30 bg-warning-soft/50 p-3 text-xs text-foreground space-y-1">
                  <p className="font-semibold text-warning">
                    {studentCount} enrolled student
                    {studentCount > 1 ? "s" : ""} will be unlinked from this
                    class
                  </p>
                  <p className="text-foreground-muted">
                    Student profiles, accounts, and academic enrollment history
                    will be preserved.
                  </p>
                </div>
              )}

              {hasHistory && (
                <div className="rounded-lg border border-warning/30 bg-warning-soft/50 p-3 text-xs text-foreground space-y-1">
                  <p className="font-semibold text-warning">
                    Historical Records Detected
                  </p>
                  <p className="text-foreground-muted">
                    Associated records: {attendanceCount} attendance session(s),{" "}
                    {testCount} test(s), {feeStructureCount} fee structure(s).
                    The class will be archived/soft-deleted rather than
                    hard-deleted so all attendance, test, payment, and audit
                    history remains intact.
                  </p>
                </div>
              )}

              <div className="space-y-1.5">
                <label
                  htmlFor={`confirm-delete-class-${classId}`}
                  className="block text-xs font-medium text-foreground"
                >
                  Type{" "}
                  <span className="font-mono font-semibold text-danger">
                    {className}
                  </span>{" "}
                  to confirm:
                </label>
                <input
                  id={`confirm-delete-class-${classId}`}
                  type="text"
                  value={confirmationName}
                  onChange={(e) => setConfirmationName(e.target.value)}
                  placeholder={className}
                  autoComplete="off"
                  disabled={submitting || hasActiveBatches}
                  className="w-full rounded-lg border border-border-strong bg-surface px-3 py-2 text-sm text-foreground placeholder:text-foreground-muted/60 focus:border-danger focus:outline-none focus:ring-2 focus:ring-danger/20 disabled:opacity-60"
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
                  {submitting ? "Deleting..." : "Delete Class"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
