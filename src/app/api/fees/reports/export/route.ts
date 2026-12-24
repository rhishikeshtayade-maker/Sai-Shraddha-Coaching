import { NextResponse } from "next/server";
import { getAuthorizedAdminForAction } from "@/lib/auth/session";
import { escapeCsvCell } from "@/lib/csv";
import { PAYMENT_METHOD_LABELS, type PaymentMethod } from "@/lib/validations/fees";

export async function GET(request: Request) {
  const auth = await getAuthorizedAdminForAction();
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const from = (searchParams.get("from") ?? "").trim();
  const to = (searchParams.get("to") ?? "").trim();

  let query = auth.supabase
    .from("payments")
    .select(
      `
      payment_date,
      amount,
      payment_method,
      transaction_reference,
      status,
      students ( student_code, full_name ),
      student_fee_accounts ( student_label_snapshot, fee_structures ( name ) ),
      payment_receipts ( receipt_number )
    `
    )
    .eq("institute_id", auth.instituteId)
    .order("payment_date", { ascending: false });

  if (/^\d{4}-\d{2}-\d{2}$/.test(from)) query = query.gte("payment_date", from);
  if (/^\d{4}-\d{2}-\d{2}$/.test(to)) query = query.lte("payment_date", to);

  const { data: rows } = await query;

  const header = [
    "Receipt No",
    "Payment Date",
    "Student ID",
    "Student Name",
    "Fee Structure",
    "Method",
    "Reference",
    "Amount (INR)",
    "Status",
  ].join(",");

  const lines = (rows ?? []).map((r) => {
    const stu = Array.isArray(r.students) ? r.students[0] : r.students;
    const acc = Array.isArray(r.student_fee_accounts)
      ? r.student_fee_accounts[0]
      : r.student_fee_accounts;
    const fs = acc?.fee_structures
      ? Array.isArray(acc.fee_structures)
        ? acc.fee_structures[0]
        : acc.fee_structures
      : null;
    const rec = Array.isArray(r.payment_receipts)
      ? r.payment_receipts[0]
      : r.payment_receipts;

    return [
      escapeCsvCell(rec?.receipt_number ?? "-"),
      escapeCsvCell(r.payment_date),
      escapeCsvCell(stu?.student_code ?? "-"),
      escapeCsvCell(stu?.full_name ?? acc?.student_label_snapshot ?? "Student"),
      escapeCsvCell(fs?.name ?? "-"),
      escapeCsvCell(
        PAYMENT_METHOD_LABELS[r.payment_method as PaymentMethod] ??
          r.payment_method
      ),
      escapeCsvCell(r.transaction_reference ?? ""),
      escapeCsvCell(r.amount),
      escapeCsvCell(r.status),
    ].join(",");
  });

  const csv = [header, ...lines].join("\r\n");

  return new NextResponse(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="sai-shraddha-fee-collection.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
