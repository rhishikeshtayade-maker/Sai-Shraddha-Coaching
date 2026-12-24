"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Trash2, X } from "lucide-react";
import {
  masterResetInstituteDataAction,
  type MasterResetDeletedCounts,
} from "@/lib/actions/settings";
import { useModalAccessibility } from "@/lib/hooks/use-modal-accessibility";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

interface MasterResetDangerZoneProps {
  instituteName: string;
}

const CONFIRMATION_PHRASE = "RESET ALL DATA";

export function MasterResetDangerZone({
  instituteName,
}: MasterResetDangerZoneProps) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [confirmationText, setConfirmationText] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [summary, setSummary] = React.useState<MasterResetDeletedCounts | null>(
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
    setSummary(null);

    try {
      const res = await masterResetInstituteDataAction({
        confirmationText: CONFIRMATION_PHRASE,
      });

      if (!res.ok) {
        setError(res.error ?? "Failed to reset institute data.");
        return;
      }

      setOpen(false);
      setConfirmationText("");
      setSummary(
        res.deleted ?? {
          notifications: 0,
          attendance: 0,
          fees: 0,
          tests: 0,
          students_and_people: 0,
          academic_structure: 0,
          audit_logs: 0,
          non_admin_profiles: 0,
        }
      );
      router.refresh();
    } catch {
      setError("An unexpected error occurred while resetting institute data.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <Card className="border-danger/40">
        <CardHeader>
          <div className="flex items-center gap-2 text-danger">
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <CardTitle className="text-danger">
              Danger Zone — Master Reset
            </CardTitle>
          </div>
          <CardDescription>
            Factory reset {instituteName} for a clean client handover.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="rounded-lg border border-danger/25 bg-danger-soft/30 p-4 text-xs space-y-2">
            <p className="font-semibold text-danger text-sm">
              What gets permanently deleted:
            </p>
            <p className="text-foreground-secondary leading-relaxed">
              Students, parent records, teachers, batches, classes, subjects,
              enrollment codes, attendance sessions/records, fee structures,
              accounts, payments, receipts, tests, questions, attempts, results,
              notifications, push subscriptions, audit logs, and non-admin user
              profiles.
            </p>
            <p className="text-foreground font-medium pt-1">
              What stays safe: Your admin login account, the{" "}
              <strong>{instituteName}</strong> institute profile, and all
              database schema/security rules.
            </p>
          </div>

          {summary && (
            <div
              role="status"
              className="rounded-lg border border-success/30 bg-success-soft px-4 py-3 text-xs text-success space-y-1.5"
            >
              <p className="font-semibold text-sm">
                Master Reset complete — institute is fresh and ready.
              </p>
              <p>
                Deleted: {summary.students_and_people} student/people/roster
                row(s), {summary.academic_structure} class/batch/subject row(s),{" "}
                {summary.attendance} attendance row(s), {summary.fees}{" "}
                fee/payment/receipt row(s), {summary.tests} test/result row(s),{" "}
                {summary.notifications} notification/push row(s),{" "}
                {summary.non_admin_profiles} non-admin profile(s),{" "}
                {summary.audit_logs} audit log(s).
              </p>
              <p className="text-[11px] opacity-90">
                Reminder: remove any old non-admin auth logins manually in
                Supabase Dashboard → Authentication → Users if desired.
              </p>
            </div>
          )}

          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 rounded-lg border border-danger/25 bg-surface p-4">
            <div className="space-y-0.5">
              <p className="text-sm font-semibold text-foreground">
                Reset All Institute Data
              </p>
              <p className="text-xs text-foreground-muted">
                Irreversible operation. You will be asked to type{" "}
                <code className="font-mono font-semibold text-danger">
                  {CONFIRMATION_PHRASE}
                </code>{" "}
                to confirm.
              </p>
            </div>
            <button
              type="button"
              onClick={openModal}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-danger px-4 py-2 text-xs font-semibold text-white hover:bg-danger/90 transition-colors shrink-0 self-start sm:self-center cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              Reset All Institute Data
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
            className="w-full max-w-lg rounded-xl border border-danger/30 bg-surface shadow-xl outline-none"
          >
            <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
              <div className="flex items-center gap-2 text-danger">
                <AlertTriangle className="h-5 w-5 shrink-0" aria-hidden="true" />
                <h2
                  id={titleId}
                  className="text-base font-semibold text-foreground"
                >
                  Confirm Master Reset
                </h2>
              </div>
              <button
                type="button"
                onClick={closeModal}
                disabled={submitting}
                aria-label="Close confirmation dialog"
                className="rounded-md p-1 text-foreground-muted hover:bg-surface-muted hover:text-foreground transition-colors cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmReset} className="p-5 space-y-4">
              <div className="rounded-lg border border-danger/30 bg-danger-soft/50 p-3.5 text-xs space-y-1.5">
                <p className="font-semibold text-danger text-sm">
                  This action cannot be undone.
                </p>
                <p className="text-foreground leading-relaxed">
                  All students, parents, teachers, classes, batches, attendance,
                  fees/receipts, tests/results, notifications, push
                  subscriptions, and non-admin profiles for{" "}
                  <strong>{instituteName}</strong> will be permanently wiped.
                </p>
                <p className="text-foreground-muted">
                  Only your admin account and the institute settings remain.
                </p>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="master-reset-confirm-input"
                  className="block text-xs font-medium text-foreground"
                >
                  Type{" "}
                  <span className="font-mono font-semibold text-danger">
                    {CONFIRMATION_PHRASE}
                  </span>{" "}
                  to confirm:
                </label>
                <input
                  id="master-reset-confirm-input"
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
                  className="rounded-lg border border-border-strong bg-surface px-4 py-2 text-xs font-medium text-foreground hover:bg-surface-muted transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!canConfirm}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-danger px-4 py-2 text-xs font-semibold text-white hover:bg-danger/90 disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  {submitting
                    ? "Resetting Institute Data..."
                    : "Confirm Master Reset"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
