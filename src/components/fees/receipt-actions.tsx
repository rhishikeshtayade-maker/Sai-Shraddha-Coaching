"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, CheckCircle2, Download, RefreshCw } from "lucide-react";
import { regenerateReceiptAction } from "@/lib/actions/fees";
import { Button } from "@/components/ui/button";

export function ReceiptActions({
  paymentId,
  isVoid,
}: {
  paymentId: string;
  isVoid: boolean;
}) {
  const router = useRouter();
  const pendingRef = React.useRef(false);
  const [busy, setBusy] = React.useState(false);
  const [feedback, setFeedback] = React.useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  async function handleRegenerate() {
    if (pendingRef.current || busy || isVoid) return;
    pendingRef.current = true;
    setBusy(true);
    setFeedback(null);

    try {
      const res = await regenerateReceiptAction(paymentId);
      if (!res.success) {
        setFeedback({
          type: "error",
          message: res.error ?? "Failed to regenerate receipt.",
        });
        return;
      }

      setFeedback({
        type: "success",
        message: res.data?.receiptNumber
          ? `Receipt ${res.data.receiptNumber} regenerated.`
          : "Receipt regenerated.",
      });
      router.refresh();
    } catch (err) {
      setFeedback({
        type: "error",
        message:
          err instanceof Error
            ? err.message
            : "Network error while regenerating receipt. Please try again.",
      });
    } finally {
      pendingRef.current = false;
      setBusy(false);
    }
  }

  if (isVoid) {
    return <span className="text-xs text-danger font-medium">Void</span>;
  }

  return (
    <div className="flex flex-col items-end gap-1.5">
      <div className="flex items-center gap-2">
        <a
          href={`/api/fees/receipts/${paymentId}/pdf`}
          className="inline-flex items-center gap-1 h-8 px-2.5 rounded border border-border-strong text-xs font-medium hover:bg-surface-muted"
        >
          <Download className="h-3.5 w-3.5" />
          <span>Download PDF</span>
        </a>
        <Button
          type="button"
          size="sm"
          variant="outline"
          isLoading={busy}
          disabled={busy}
          onClick={handleRegenerate}
        >
          <RefreshCw className="h-3.5 w-3.5" />
          <span>Regenerate</span>
        </Button>
      </div>
      {feedback && (
        <p
          role={feedback.type === "error" ? "alert" : "status"}
          className={`inline-flex items-center gap-1 text-[11px] font-medium ${
            feedback.type === "error" ? "text-danger" : "text-success"
          }`}
        >
          {feedback.type === "error" ? (
            <AlertCircle className="h-3 w-3 shrink-0" />
          ) : (
            <CheckCircle2 className="h-3 w-3 shrink-0" />
          )}
          <span>{feedback.message}</span>
        </p>
      )}
    </div>
  );
}
