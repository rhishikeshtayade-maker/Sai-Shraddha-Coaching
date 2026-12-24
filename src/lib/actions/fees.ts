"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getAuthorizedAdminForAction } from "@/lib/auth/session";
import {
  assignFeeStructureSchema,
  correctPaymentSchema,
  createFeeStructureSchema,
  feeSettingsSchema,
  recordPaymentSchema,
  resetAllPaymentsSchema,
  type AssignFeeStructureInput,
  type CorrectPaymentInput,
  type CreateFeeStructureInput,
  type FeeSettingsInput,
  type RecordPaymentInput,
  type ResetAllPaymentsInput,
} from "@/lib/validations/fees";
import type { ActionResult } from "@/lib/auth/actions";

function revalidateFeePaths() {
  revalidatePath("/admin/fees");
  revalidatePath("/admin/fees/structures");
  revalidatePath("/admin/fees/students");
  revalidatePath("/admin/fees/payments");
  revalidatePath("/admin/fees/receipts");
  revalidatePath("/admin/fees/reports");
  revalidatePath("/admin/fees/settings");
  revalidatePath("/admin/dashboard");
  revalidatePath("/student/fees");
  revalidatePath("/student/dashboard");
}

export async function createFeeStructureAction(
  input: CreateFeeStructureInput
): Promise<ActionResult<{ id: string }>> {
  const parsed = createFeeStructureSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Invalid fee structure",
    };
  }

  const auth = await getAuthorizedAdminForAction();
  if (!auth.ok) return { success: false, error: auth.error };

  const v = parsed.data;
  const instSum = v.installments.reduce((s, i) => s + Number(i.amount), 0);
  if (Math.abs(instSum - v.totalAmount) > 0.05) {
    return {
      success: false,
      error: `Sum of installments (${instSum}) must match total fee (${v.totalAmount}).`,
    };
  }

  const { data: created, error } = await auth.supabase
    .from("fee_structures")
    .insert({
      institute_id: auth.instituteId,
      name: v.name,
      class_id: v.classId,
      batch_id: v.batchId || null,
      subject: v.subject || null,
      total_amount: v.totalAmount,
      payment_frequency: v.paymentFrequency,
      installment_count: v.installments.length,
      installment_configuration: v.installments,
      description: v.description || null,
      is_active: v.isActive,
      created_by: auth.userId,
    })
    .select("id")
    .single();

  if (error || !created) {
    return {
      success: false,
      error: error?.message ?? "Failed to create fee structure.",
    };
  }

  await auth.supabase.from("financial_audit_logs").insert({
    institute_id: auth.instituteId,
    actor_id: auth.userId,
    action: "fee_structure.created",
    entity_type: "fee_structures",
    entity_id: created.id,
    new_values: { name: v.name, total_amount: v.totalAmount, frequency: v.paymentFrequency },
  });

  revalidateFeePaths();
  return { success: true, data: { id: created.id } };
}

export async function toggleFeeStructureStatusAction(
  id: string,
  isActive: boolean
): Promise<ActionResult> {
  if (!z.string().uuid().safeParse(id).success) {
    return { success: false, error: "Invalid fee structure ID." };
  }

  const auth = await getAuthorizedAdminForAction();
  if (!auth.ok) return { success: false, error: auth.error };

  const { error } = await auth.supabase
    .from("fee_structures")
    .update({ is_active: isActive })
    .eq("id", id)
    .eq("institute_id", auth.instituteId);

  if (error) return { success: false, error: error.message };

  revalidateFeePaths();
  return { success: true };
}

export async function assignFeeStructureAction(
  input: AssignFeeStructureInput
): Promise<ActionResult<{ assigned: number; skipped: number }>> {
  const parsed = assignFeeStructureSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Invalid assignment payload",
    };
  }

  const auth = await getAuthorizedAdminForAction();
  if (!auth.ok) return { success: false, error: auth.error };

  const uniqueStudentIds = Array.from(new Set(parsed.data.studentIds));

  const { data, error } = await auth.supabase.rpc(
    "assign_fee_structure_to_students",
    {
      p_fee_structure_id: parsed.data.feeStructureId,
      p_student_ids: uniqueStudentIds,
      p_discount_amount: parsed.data.discountAmount,
    }
  );

  if (error || !data) {
    return {
      success: false,
      error: error?.message ?? "Failed to assign fee structure.",
    };
  }

  const res = data as { assigned: number; skipped: number };
  revalidateFeePaths();
  return { success: true, data: res };
}

export async function recordStudentPaymentAction(
  input: RecordPaymentInput
): Promise<
  ActionResult<{
    paymentId: string;
    receiptId: string;
    receiptNumber: string;
    idempotentReplay: boolean;
  }>
> {
  const parsed = recordPaymentSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Invalid payment details",
    };
  }

  const auth = await getAuthorizedAdminForAction();
  if (!auth.ok) return { success: false, error: auth.error };

  const v = parsed.data;
  const { data, error } = await auth.supabase.rpc("record_student_payment", {
    p_fee_account_id: v.feeAccountId,
    p_amount: v.amount,
    p_payment_method: v.paymentMethod,
    p_payment_date: v.paymentDate,
    p_transaction_reference: v.transactionReference || null,
    p_remarks: v.remarks || null,
    p_installment_id: v.installmentId || null,
    p_allow_advance: v.allowAdvance,
    p_idempotency_key: v.idempotencyKey || null,
    p_proof_path: v.proofPath || null,
    p_proof_metadata: v.proofMetadata ?? null,
  });

  if (error || !data) {
    if (error?.code === "23505" && v.idempotencyKey) {
      return {
        success: false,
        error:
          "This payment submission is already being processed. Retry once with the same form to retrieve the existing receipt.",
      };
    }
    return {
      success: false,
      error: error?.message ?? "Failed to record payment.",
    };
  }

  const res = data as {
    payment_id: string;
    receipt_id: string;
    receipt_number: string;
    idempotent_replay?: boolean;
  };

  // Best-effort in-app notification to the specific student (never fail payment save).
  if (!res.idempotent_replay) {
    try {
      const { data: accountRow } = await auth.supabase
        .from("student_fee_accounts")
        .select("student_id")
        .eq("id", v.feeAccountId)
        .eq("institute_id", auth.instituteId)
        .maybeSingle();

      if (accountRow?.student_id) {
        const { data: studentRow } = await auth.supabase
          .from("students")
          .select("profile_id")
          .eq("id", accountRow.student_id)
          .eq("institute_id", auth.instituteId)
          .maybeSingle();

        if (studentRow?.profile_id) {
          const { buildFeePaymentNotification } = await import(
            "@/lib/notifications/student-notifications"
          );
          const built = buildFeePaymentNotification({
            paymentId: res.payment_id,
            amount: v.amount,
            receiptNumber: res.receipt_number,
            paymentDate: v.paymentDate,
          });
          const { error: notifError } = await auth.supabase
            .from("notifications")
            .upsert(
              {
                institute_id: auth.instituteId,
                recipient_profile_id: studentRow.profile_id,
                ...built,
              },
              {
                onConflict: "recipient_profile_id,dedupe_key",
                ignoreDuplicates: true,
              }
            );
          if (notifError) {
            console.error(
              "[fees:notifications] payment insert failed:",
              notifError.code,
              notifError.message
            );
          }

          const { dispatchWebPushNotifications } = await import(
            "@/lib/notifications/web-push"
          );
          await dispatchWebPushNotifications(
            auth.supabase,
            [
              {
                recipientProfileId: studentRow.profile_id,
                title: built.title,
                body: built.message,
                url: built.link_url,
              },
            ],
            "fees.payment"
          );
        }
      }
    } catch (err) {
      console.error("[fees:notifications] payment unexpected error:", err);
    }
  }

  revalidateFeePaths();
  return {
    success: true,
    data: {
      paymentId: res.payment_id,
      receiptId: res.receipt_id,
      receiptNumber: res.receipt_number,
      idempotentReplay: Boolean(res.idempotent_replay),
    },
  };
}

export async function sendFeeReminderAction(
  feeAccountId: string
): Promise<ActionResult> {
  if (!z.string().uuid().safeParse(feeAccountId).success) {
    return { success: false, error: "Invalid fee account ID." };
  }

  const auth = await getAuthorizedAdminForAction();
  if (!auth.ok) return { success: false, error: auth.error };

  const [{ data: acc, error: accErr }, { data: paymentRows }] =
    await Promise.all([
      auth.supabase
        .from("student_fee_accounts")
        .select(
          "id, student_id, final_amount, status, fee_structures ( name )"
        )
        .eq("id", feeAccountId)
        .eq("institute_id", auth.instituteId)
        .maybeSingle(),
      auth.supabase
        .from("payments")
        .select("amount, status")
        .eq("fee_account_id", feeAccountId)
        .eq("institute_id", auth.instituteId)
        .in("status", ["confirmed", "corrected"]),
    ]);

  if (accErr || !acc) {
    return { success: false, error: "Fee account not found." };
  }
  if (acc.status === "cancelled") {
    return { success: false, error: "Cannot send reminder for a cancelled account." };
  }

  const paid = (paymentRows ?? []).reduce(
    (sum, p) => sum + Number(p.amount),
    0
  );
  const outstanding = Math.max(Number(acc.final_amount) - paid, 0);
  if (outstanding <= 0) {
    return { success: false, error: "No outstanding balance due on this account." };
  }

  const { data: studentRow } = await auth.supabase
    .from("students")
    .select("profile_id")
    .eq("id", acc.student_id)
    .eq("institute_id", auth.instituteId)
    .maybeSingle();

  if (!studentRow?.profile_id) {
    return {
      success: false,
      error: "This student has not linked an app account yet.",
    };
  }

  const fs = Array.isArray(acc.fee_structures)
    ? acc.fee_structures[0]
    : acc.fee_structures;

  const { getTodayIsoDateIST } = await import("@/lib/date-format");
  const { buildFeeReminderNotification } = await import(
    "@/lib/notifications/student-notifications"
  );
  const built = buildFeeReminderNotification({
    feeAccountId: acc.id,
    amountDue: outstanding,
    reminderDate: getTodayIsoDateIST(),
    structureName: fs?.name ?? null,
  });

  const { error: notifError } = await auth.supabase
    .from("notifications")
    .upsert(
      {
        institute_id: auth.instituteId,
        recipient_profile_id: studentRow.profile_id,
        ...built,
      },
      {
        onConflict: "recipient_profile_id,dedupe_key",
        ignoreDuplicates: true,
      }
    );

  if (notifError) {
    return {
      success: false,
      error: notifError.message || "Failed to send fee reminder.",
    };
  }

  try {
    const { dispatchWebPushNotifications } = await import(
      "@/lib/notifications/web-push"
    );
    await dispatchWebPushNotifications(
      auth.supabase,
      [
        {
          recipientProfileId: studentRow.profile_id,
          title: built.title,
          body: built.message,
          url: built.link_url,
        },
      ],
      "fees.reminder"
    );
  } catch (err) {
    console.error("[fees:notifications] reminder push error:", err);
  }

  return { success: true };
}

export async function correctStudentPaymentAction(
  input: CorrectPaymentInput
): Promise<ActionResult> {
  const parsed = correctPaymentSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Invalid correction request",
    };
  }

  const auth = await getAuthorizedAdminForAction();
  if (!auth.ok) return { success: false, error: auth.error };

  const v = parsed.data;
  const { error } = await auth.supabase.rpc("correct_student_payment", {
    p_payment_id: v.paymentId,
    p_action: v.action,
    p_new_amount: v.action === "correct" ? v.newAmount ?? null : null,
    p_reason: v.reason,
  });

  if (error) return { success: false, error: error.message };

  revalidateFeePaths();
  return { success: true };
}

export async function regenerateReceiptAction(
  paymentId: string
): Promise<ActionResult<{ receiptNumber: string }>> {
  if (!z.string().uuid().safeParse(paymentId).success) {
    return { success: false, error: "Invalid payment ID." };
  }

  const auth = await getAuthorizedAdminForAction();
  if (!auth.ok) return { success: false, error: auth.error };

  const { data: updated, error } = await auth.supabase
    .from("payment_receipts")
    .update({
      receipt_status: "regenerated",
      generated_at: new Date().toISOString(),
      generated_by: auth.userId,
    })
    .eq("payment_id", paymentId)
    .eq("institute_id", auth.instituteId)
    .neq("receipt_status", "void")
    .select("id, receipt_number")
    .maybeSingle();

  if (error) return { success: false, error: error.message };
  if (!updated) {
    return {
      success: false,
      error: "Receipt not found or cannot be regenerated (it may be void).",
    };
  }

  await auth.supabase.from("financial_audit_logs").insert({
    institute_id: auth.instituteId,
    actor_id: auth.userId,
    action: "receipt.regenerated",
    entity_type: "payment_receipts",
    entity_id: paymentId,
  });

  revalidateFeePaths();
  return {
    success: true,
    data: { receiptNumber: updated.receipt_number },
  };
}

export async function updateFeeSettingsAction(
  input: FeeSettingsInput
): Promise<ActionResult> {
  const parsed = feeSettingsSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Invalid settings",
    };
  }

  const auth = await getAuthorizedAdminForAction();
  if (!auth.ok) return { success: false, error: auth.error };

  const v = parsed.data;
  const { error } = await auth.supabase.from("fee_settings").upsert(
    {
      institute_id: auth.instituteId,
      receipt_prefix: v.receiptPrefix.toUpperCase(),
      next_receipt_number: v.nextReceiptNumber,
      currency: v.currency,
      default_payment_instructions: v.defaultPaymentInstructions || null,
      receipt_footer: v.receiptFooter,
      authorized_signatory: v.authorizedSignatory,
    },
    { onConflict: "institute_id" }
  );

  if (error) return { success: false, error: error.message };

  await auth.supabase.from("financial_audit_logs").insert({
    institute_id: auth.instituteId,
    actor_id: auth.userId,
    action: "fee_settings.updated",
    entity_type: "fee_settings",
    entity_id: auth.instituteId,
    new_values: {
      receipt_prefix: v.receiptPrefix.toUpperCase(),
      next_receipt_number: v.nextReceiptNumber,
    },
  });

  revalidateFeePaths();
  return { success: true };
}

export async function resetAllPaymentRecordsAction(
  input: ResetAllPaymentsInput
): Promise<
  ActionResult<{
    deletedPayments: number;
    deletedReceipts: number;
    deletedAllocations: number;
  }>
> {
  const parsed = resetAllPaymentsSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      error:
        parsed.error.issues[0]?.message ??
        "Type RESET ALL PAYMENTS exactly to confirm.",
    };
  }

  const auth = await getAuthorizedAdminForAction();
  if (!auth.ok) return { success: false, error: auth.error };

  const { data, error } = await auth.supabase.rpc(
    "reset_all_institute_payments",
    {
      p_confirmation_text: parsed.data.confirmationText,
    }
  );

  if (error || !data) {
    return {
      success: false,
      error: error?.message ?? "Failed to reset payment records.",
    };
  }

  const res = data as {
    deleted_payments?: number;
    deleted_receipts?: number;
    deleted_allocations?: number;
  };

  revalidateFeePaths();
  return {
    success: true,
    data: {
      deletedPayments: res.deleted_payments ?? 0,
      deletedReceipts: res.deleted_receipts ?? 0,
      deletedAllocations: res.deleted_allocations ?? 0,
    },
  };
}
