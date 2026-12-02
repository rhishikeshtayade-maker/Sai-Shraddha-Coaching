"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Archive } from "lucide-react";
import { archiveStudentAction } from "@/lib/actions/students";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Alert } from "@/components/ui/alert";

interface ArchiveStudentButtonProps {
  studentId: string;
  studentName: string;
  disabled?: boolean;
}

export function ArchiveStudentButton({
  studentId,
  studentName,
  disabled = false,
}: ArchiveStudentButtonProps) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [isLoading, setIsLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function handleConfirm() {
    setIsLoading(true);
    setError(null);
    const result = await archiveStudentAction(studentId);
    setIsLoading(false);

    if (!result.success) {
      setError(result.error ?? "Failed to archive student.");
      setOpen(false);
      return;
    }

    setOpen(false);
    router.push("/students");
    router.refresh();
  }

  return (
    <>
      <div className="space-y-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled}
          onClick={() => setOpen(true)}
          className="text-danger hover:bg-danger-soft border-danger/30"
        >
          <Archive className="h-4 w-4" aria-hidden="true" />
          <span>Archive</span>
        </Button>
        {error && <Alert variant="error">{error}</Alert>}
      </div>

      <ConfirmDialog
        open={open}
        title="Archive student?"
        description={`Are you sure you want to archive ${studentName}? They will be removed from active batches and hidden from default active student lists, while preserving historical records.`}
        confirmLabel="Archive Student"
        isLoading={isLoading}
        onConfirm={handleConfirm}
        onCancel={() => setOpen(false)}
      />
    </>
  );
}
