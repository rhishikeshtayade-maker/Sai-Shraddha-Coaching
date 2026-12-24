"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { useModalAccessibility } from "@/lib/hooks/use-modal-accessibility";
import { AlertTriangle, Trash2 } from "lucide-react";
import { permanentlyDeleteStudentAction } from "@/lib/actions/students";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/alert";

interface DeleteStudentButtonProps {
  studentId: string;
  studentCode: string;
  fullName: string;
  classGrade: string;
}

export function DeleteStudentButton({
  studentId,
  studentCode,
  fullName,
  classGrade,
}: DeleteStudentButtonProps) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [confirmInput, setConfirmInput] = React.useState("");
  const [isDeleting, setIsDeleting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const isMatched = confirmInput.trim() === studentCode;

  const dialogRef = React.useRef<HTMLFormElement>(null);
  const titleId = React.useId();
  const descriptionId = React.useId();

  const handleClose = React.useCallback(() => {
    if (isDeleting) return;
    setOpen(false);
    setConfirmInput("");
    setError(null);
  }, [isDeleting]);

  useModalAccessibility({
    open,
    onClose: handleClose,
    disabled: isDeleting,
    containerRef: dialogRef,
  });

  function handleOpen() {
    setConfirmInput("");
    setError(null);
    setOpen(true);
  }

  async function handleConfirmDelete(e: React.FormEvent) {
    e.preventDefault();
    if (!isMatched || isDeleting) return;

    setIsDeleting(true);
    setError(null);

    const res = await permanentlyDeleteStudentAction({
      studentId,
      confirmStudentCode: confirmInput.trim(),
    });

    setIsDeleting(false);

    if (!res.success) {
      setError(res.error ?? "Failed to permanently delete student.");
      return;
    }

    setOpen(false);
    router.push("/students?deleted=1");
    router.refresh();
  }

  return (
    <>
      <button
        type="button"
        onClick={handleOpen}
        className="inline-flex items-center gap-1 text-xs font-medium text-danger hover:underline cursor-pointer"
      >
        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
        <span>Delete</span>
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby={titleId}
          aria-describedby={descriptionId}
        >
          <div
            className="fixed inset-0 bg-foreground/40 backdrop-blur-[1px]"
            onClick={handleClose}
            aria-hidden="true"
          />
          <form
            ref={dialogRef}
            tabIndex={-1}
            onSubmit={handleConfirmDelete}
            className="relative z-10 w-full max-w-md rounded-xl bg-surface border border-border shadow-xl p-6 space-y-4 text-left outline-none"
          >
            <div className="flex items-start gap-3">
              <div className="h-10 w-10 rounded-full bg-danger-soft text-danger flex items-center justify-center shrink-0">
                <AlertTriangle className="h-5 w-5" aria-hidden="true" />
              </div>
              <div className="space-y-1">
                <h2
                  id={titleId}
                  className="text-base font-semibold text-foreground"
                >
                  Permanently Delete Student
                </h2>
                <p
                  id={descriptionId}
                  className="text-xs text-foreground-muted leading-relaxed"
                >
                  Are you sure you want to permanently delete this student? This
                  action will remove the student&apos;s account, personal
                  information and associated records. This action cannot be
                  undone.
                </p>
              </div>
            </div>

            <div className="p-3 rounded-lg bg-surface-muted/60 border border-border space-y-1 text-xs">
              <div className="flex justify-between gap-2">
                <span className="text-foreground-muted">Full Name:</span>
                <span className="font-semibold text-foreground">{fullName}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-foreground-muted">Student ID:</span>
                <span className="font-mono font-semibold text-foreground">
                  {studentCode}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-foreground-muted">Academic Class:</span>
                <span className="font-medium text-foreground">{classGrade}</span>
              </div>
            </div>

            {error && <Alert variant="error">{error}</Alert>}

            <div className="space-y-1.5">
              <label
                htmlFor={`confirm-student-id-${studentId}`}
                className="text-xs font-semibold text-foreground block"
              >
                Type <span className="font-mono text-danger">{studentCode}</span>{" "}
                to confirm:
              </label>
              <input
                id={`confirm-student-id-${studentId}`}
                type="text"
                autoComplete="off"
                value={confirmInput}
                onChange={(e) => setConfirmInput(e.target.value)}
                placeholder={studentCode}
                disabled={isDeleting}
                className="w-full h-10 px-3 rounded-lg bg-surface text-sm font-mono text-foreground border border-border-strong focus:outline-none focus:ring-2 focus:ring-danger/20 focus:border-danger"
              />
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleClose}
                disabled={isDeleting}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="danger"
                size="sm"
                disabled={!isMatched || isDeleting}
                isLoading={isDeleting}
              >
                Permanently Delete
              </Button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
