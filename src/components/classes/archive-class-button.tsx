"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Archive } from "lucide-react";
import { archiveClassAction } from "@/lib/actions/classes";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Alert } from "@/components/ui/alert";

interface ArchiveClassButtonProps {
  classId: string;
  classNameLabel: string;
  disabled?: boolean;
}

export function ArchiveClassButton({
  classId,
  classNameLabel,
  disabled = false,
}: ArchiveClassButtonProps) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [isLoading, setIsLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function handleConfirm() {
    setIsLoading(true);
    setError(null);
    const result = await archiveClassAction(classId);
    setIsLoading(false);

    if (!result.success) {
      setError(result.error ?? "Failed to archive class.");
      setOpen(false);
      return;
    }

    setOpen(false);
    router.push("/admin/classes");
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
          <Archive className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Archive</span>
        </Button>
        {error && <Alert variant="error">{error}</Alert>}
      </div>

      <ConfirmDialog
        open={open}
        title="Archive class?"
        description={`Are you sure you want to archive ${classNameLabel}? Students in this class will be unassigned from the class, while their student profiles and batch enrollments remain completely intact.`}
        confirmLabel="Archive Class"
        isLoading={isLoading}
        onConfirm={handleConfirm}
        onCancel={() => setOpen(false)}
      />
    </>
  );
}
