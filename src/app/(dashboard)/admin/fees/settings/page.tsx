import type { Metadata } from "next";
import { requireAdminWithInstitute } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/page-header";
import { FeesNav } from "@/components/fees/fees-nav";
import { FeeSettingsForm } from "@/components/fees/fee-settings-form";
import { ResetPaymentsDangerZone } from "@/components/fees/reset-payments-danger-zone";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Fee Settings",
};

export default async function AdminFeeSettingsPage() {
  const ctx = await requireAdminWithInstitute();
  const supabase = await createClient();

  const [{ data: settings }, { count: paymentCount }] = await Promise.all([
    supabase
      .from("fee_settings")
      .select("*")
      .eq("institute_id", ctx.institute.id)
      .maybeSingle(),
    supabase
      .from("payments")
      .select("id", { count: "exact", head: true })
      .eq("institute_id", ctx.institute.id),
  ]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Fee & Receipt Settings"
        description="Configure institute receipt numbering and payment instructions."
      />
      <FeesNav />
      <FeeSettingsForm
        initial={{
          receiptPrefix: settings?.receipt_prefix ?? "SSC",
          nextReceiptNumber: settings?.next_receipt_number ?? 1,
          defaultPaymentInstructions:
            settings?.default_payment_instructions ?? "",
          receiptFooter:
            settings?.receipt_footer ??
            "Thank you for your payment. This is a computer-generated receipt.",
          authorizedSignatory:
            settings?.authorized_signatory ?? "Authorized Signatory",
        }}
      />
      <ResetPaymentsDangerZone
        paymentCount={paymentCount ?? 0}
        instituteName={ctx.institute.name}
      />
    </div>
  );
}
