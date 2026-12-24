"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Save } from "lucide-react";
import { updateFeeSettingsAction } from "@/lib/actions/fees";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/alert";

interface FeeSettingsFormProps {
  initial: {
    receiptPrefix: string;
    nextReceiptNumber: number;
    defaultPaymentInstructions: string;
    receiptFooter: string;
    authorizedSignatory: string;
  };
}

export function FeeSettingsForm({ initial }: FeeSettingsFormProps) {
  const router = useRouter();
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [success, setSuccess] = React.useState<string | null>(null);

  const [receiptPrefix, setReceiptPrefix] = React.useState(initial.receiptPrefix);
  const [nextReceiptNumber, setNextReceiptNumber] = React.useState(
    initial.nextReceiptNumber
  );
  const [defaultPaymentInstructions, setDefaultPaymentInstructions] =
    React.useState(initial.defaultPaymentInstructions);
  const [receiptFooter, setReceiptFooter] = React.useState(initial.receiptFooter);
  const [authorizedSignatory, setAuthorizedSignatory] = React.useState(
    initial.authorizedSignatory
  );

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setSuccess(null);

    const res = await updateFeeSettingsAction({
      receiptPrefix,
      nextReceiptNumber,
      currency: "INR",
      defaultPaymentInstructions,
      receiptFooter,
      authorizedSignatory,
    });

    setBusy(false);
    if (!res.success) {
      setError(res.error ?? "Failed to update settings.");
      return;
    }
    setSuccess("Fee & receipt settings saved.");
    router.refresh();
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Receipt &amp; Payment Settings</CardTitle>
        <CardDescription>
          Configure receipt numbering, currency (INR), signatory, and instructions
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit} className="space-y-4">
          {error && <Alert variant="error">{error}</Alert>}
          {success && <Alert variant="success">{success}</Alert>}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold">Receipt Prefix *</label>
              <input
                type="text"
                required
                value={receiptPrefix}
                onChange={(e) => setReceiptPrefix(e.target.value)}
                className="w-full h-10 px-3 rounded-lg bg-surface text-sm font-mono border border-border-strong"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold">Next Receipt Number *</label>
              <input
                type="number"
                min={1}
                required
                value={nextReceiptNumber}
                onChange={(e) => setNextReceiptNumber(Number(e.target.value))}
                className="w-full h-10 px-3 rounded-lg bg-surface text-sm border border-border-strong tabular-nums"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold">Currency</label>
              <input
                type="text"
                value="INR (₹)"
                disabled
                className="w-full h-10 px-3 rounded-lg bg-surface-muted text-sm border border-border text-foreground-muted"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold">Authorized Signatory *</label>
            <input
              type="text"
              required
              value={authorizedSignatory}
              onChange={(e) => setAuthorizedSignatory(e.target.value)}
              className="w-full h-10 px-3 rounded-lg bg-surface text-sm border border-border-strong"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold">
              Default Payment Instructions (Shown to Students)
            </label>
            <textarea
              rows={3}
              value={defaultPaymentInstructions}
              onChange={(e) => setDefaultPaymentInstructions(e.target.value)}
              placeholder="e.g., Pay at the Sai Shraddha Classes office via Cash, UPI, or Bank Transfer."
              className="w-full p-3 rounded-lg bg-surface text-sm border border-border-strong"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold">Receipt Footer *</label>
            <input
              type="text"
              required
              value={receiptFooter}
              onChange={(e) => setReceiptFooter(e.target.value)}
              className="w-full h-10 px-3 rounded-lg bg-surface text-sm border border-border-strong"
            />
          </div>

          <div className="flex justify-end">
            <Button type="submit" isLoading={busy}>
              <Save className="h-4 w-4" />
              <span>Save Settings</span>
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
