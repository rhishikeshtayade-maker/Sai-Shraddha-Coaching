"use client";

import * as React from "react";
import { BellRing } from "lucide-react";
import { sendFeeReminderAction } from "@/lib/actions/fees";
import { Button } from "@/components/ui/button";

interface SendFeeReminderButtonProps {
  feeAccountId: string;
}

export function SendFeeReminderButton({
  feeAccountId,
}: SendFeeReminderButtonProps) {
  const [busy, setBusy] = React.useState(false);
  const [status, setStatus] = React.useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  async function handleSend() {
    if (busy) return;
    setBusy(true);
    setStatus(null);
    try {
      const res = await sendFeeReminderAction(feeAccountId);
      if (!res.success) {
        setStatus({
          type: "error",
          text: res.error ?? "Failed to send reminder.",
        });
        return;
      }
      setStatus({ type: "success", text: "Reminder sent" });
    } catch {
      setStatus({ type: "error", text: "Network error." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col items-stretch sm:items-end gap-1">
      <Button
        type="button"
        size="sm"
        variant="outline"
        isLoading={busy}
        onClick={handleSend}
      >
        <BellRing className="h-3.5 w-3.5 text-forest" aria-hidden="true" />
        <span>Send Reminder</span>
      </Button>
      {status && (
        <span
          className={`text-[11px] font-medium ${
            status.type === "success" ? "text-success" : "text-danger"
          }`}
        >
          {status.text}
        </span>
      )}
    </div>
  );
}
