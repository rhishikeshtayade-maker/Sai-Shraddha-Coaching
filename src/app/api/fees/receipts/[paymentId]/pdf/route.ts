import { NextResponse } from "next/server";
import { z } from "zod";
import { getAuthContext } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { generateFeeReceiptPdf } from "@/lib/fees/receipt-pdf";
import {
  PAYMENT_METHOD_LABELS,
  type PaymentMethod,
} from "@/lib/validations/fees";

const PRIVATE_NO_STORE = { "Cache-Control": "private, no-store" };

export async function GET(
  request: Request,
  context: { params: Promise<{ paymentId: string }> }
) {
  const { paymentId } = await context.params;
  if (!z.string().uuid().safeParse(paymentId).success) {
    return NextResponse.json(
      { error: "Invalid payment ID" },
      { status: 400, headers: PRIVATE_NO_STORE }
    );
  }

  const ctx = await getAuthContext();
  if (!ctx || !ctx.institute) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401, headers: PRIVATE_NO_STORE }
    );
  }

  // Only admins and the owning student may download receipts
  if (ctx.profile.role !== "admin" && ctx.profile.role !== "student") {
    return NextResponse.json(
      { error: "Forbidden" },
      { status: 403, headers: PRIVATE_NO_STORE }
    );
  }

  const supabase = await createClient();

  const { data: payment } = await supabase
    .from("payments")
    .select(
      `
      id,
      institute_id,
      student_id,
      fee_account_id,
      amount,
      payment_method,
      transaction_reference,
      payment_date,
      status
    `
    )
    .eq("id", paymentId)
    .eq("institute_id", ctx.institute.id)
    .maybeSingle();

  if (!payment) {
    return NextResponse.json(
      { error: "Payment not found" },
      { status: 404, headers: PRIVATE_NO_STORE }
    );
  }

  if (ctx.profile.role === "student") {
    if (!payment.student_id || payment.status === "reversed") {
      return NextResponse.json(
        { error: "Payment not found" },
        { status: 404, headers: PRIVATE_NO_STORE }
      );
    }
    const { data: isOwn } = await supabase.rpc("is_own_student_record", {
      p_student_id: payment.student_id,
    });
    if (!isOwn) {
      return NextResponse.json(
        { error: "Payment not found" },
        { status: 404, headers: PRIVATE_NO_STORE }
      );
    }
  }

  const [
    { data: receipt },
    { data: account },
    { data: student },
    { data: settings },
  ] = await Promise.all([
    supabase
      .from("payment_receipts")
      .select("*")
      .eq("payment_id", payment.id)
      .eq("institute_id", ctx.institute.id)
      .maybeSingle(),
    supabase
      .from("student_fee_accounts")
      .select("id, student_label_snapshot, fee_structures ( name, classes ( name ) )")
      .eq("id", payment.fee_account_id)
      .maybeSingle(),
    payment.student_id
      ? supabase
          .from("students")
          .select("full_name, student_code, class_grade")
          .eq("id", payment.student_id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    supabase
      .from("fee_settings")
      .select("authorized_signatory, receipt_footer")
      .eq("institute_id", ctx.institute.id)
      .maybeSingle(),
  ]);

  if (!receipt || receipt.receipt_status === "void") {
    return NextResponse.json(
      { error: "Active receipt not found for this payment" },
      { status: 404, headers: PRIVATE_NO_STORE }
    );
  }

  // Fetch student's active batch name if available
  let batchName = "-";
  if (payment.student_id) {
    const { data: bs } = await supabase
      .from("batch_students")
      .select("batches ( name )")
      .eq("student_id", payment.student_id)
      .eq("status", "active")
      .limit(1)
      .maybeSingle();
    const bObj = bs?.batches
      ? Array.isArray(bs.batches)
        ? bs.batches[0]
        : bs.batches
      : null;
    if (bObj?.name) batchName = String(bObj.name);
  }

  const fsObj = account?.fee_structures
    ? Array.isArray(account.fee_structures)
      ? account.fee_structures[0]
      : account.fee_structures
    : null;
  const clsObj = fsObj?.classes
    ? Array.isArray(fsObj.classes)
      ? fsObj.classes[0]
      : fsObj.classes
    : null;

  let logoBytes: Uint8Array | null = null;
  try {
    const logoUrl = new URL("/sai-shraddha-logo.jpg", request.url);
    const logoRes = await fetch(logoUrl);
    if (logoRes.ok) {
      logoBytes = new Uint8Array(await logoRes.arrayBuffer());
    }
  } catch {
    logoBytes = null;
  }

  const pdfBytes = await generateFeeReceiptPdf({
    instituteName: ctx.institute.name || "Sai Shraddha Classes",
    receiptNumber: receipt.receipt_number,
    paymentDate: String(payment.payment_date),
    studentName:
      student?.full_name ?? account?.student_label_snapshot ?? "Student",
    studentCode: student?.student_code ?? "N/A",
    className: student?.class_grade ?? clsObj?.name ?? "-",
    batchName,
    feeDescription: fsObj?.name ?? "Coaching Fee",
    amountReceived: Number(payment.amount),
    paymentMethodLabel:
      PAYMENT_METHOD_LABELS[payment.payment_method as PaymentMethod] ??
      payment.payment_method,
    transactionReference: payment.transaction_reference,
    previousBalance: Number(receipt.previous_balance),
    remainingBalance: Number(receipt.remaining_balance),
    authorizedSignatory:
      settings?.authorized_signatory ?? "Authorized Signatory",
    receiptFooter:
      settings?.receipt_footer ??
      "Thank you for your payment. This is a computer-generated receipt.",
    logoBytes,
  });

  // Persist generated PDF to private fee-documents Storage bucket if admin requests
  if (ctx.profile.role === "admin" && !receipt.storage_path) {
    const storagePath = `${ctx.institute.id}/receipts/${receipt.receipt_number}.pdf`;
    await supabase.storage
      .from("fee-documents")
      .upload(storagePath, pdfBytes, {
        contentType: "application/pdf",
        upsert: true,
      })
      .then(async ({ error }) => {
        if (!error) {
          await supabase
            .from("payment_receipts")
            .update({ storage_path: storagePath })
            .eq("id", receipt.id);
        }
      })
      .catch(() => null);
  }

  return new NextResponse(Buffer.from(pdfBytes), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${receipt.receipt_number}.pdf"`,
      "Cache-Control": "private, no-store",
    },
  });
}
