"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getSupabaseEnv } from "@/lib/supabase/env";
import { getAuthorizedAdminForAction } from "@/lib/auth/session";
import {
  redeemEnrollmentCodeSchema,
  studentBatchEnrollmentSchema,
  type RedeemEnrollmentCodeInput,
  type StudentBatchEnrollmentInput,
} from "@/lib/validations/enrollment";
import type { ActionResult } from "@/lib/auth/actions";

export async function generateStudentEnrollmentCodeAction(
  studentId: string
): Promise<ActionResult<{ code: string }>> {
  const auth = await getAuthorizedAdminForAction();
  if (!auth.ok) {
    return { success: false, error: auth.error };
  }

  const { data, error } = await auth.supabase.rpc(
    "generate_student_enrollment_code",
    {
      p_student_id: studentId,
      p_expires_days: 7,
    }
  );

  if (error || !data) {
    return {
      success: false,
      error: error?.message ?? "Failed to generate enrollment code.",
    };
  }

  revalidatePath(`/students/${studentId}`);

  return { success: true, data: { code: String(data) } };
}

export async function revokeEnrollmentCodeAction(
  codeId: string,
  studentId: string
): Promise<ActionResult> {
  const auth = await getAuthorizedAdminForAction();
  if (!auth.ok) {
    return { success: false, error: auth.error };
  }

  const { error } = await auth.supabase
    .from("enrollment_codes")
    .update({ revoked_at: new Date().toISOString() })
    .eq("id", codeId)
    .eq("institute_id", auth.instituteId)
    .is("used_at", null);

  if (error) {
    return { success: false, error: error.message };
  }

  revalidatePath(`/students/${studentId}`);
  return { success: true };
}

export async function generateTeacherEnrollmentCodeAction(
  batchId: string
): Promise<ActionResult<{ code: string }>> {
  const idParsed = z.string().uuid("Invalid batch ID").safeParse(batchId);
  if (!idParsed.success) {
    return { success: false, error: "Invalid batch selected." };
  }

  const auth = await getAuthorizedAdminForAction();
  if (!auth.ok) {
    return { success: false, error: auth.error };
  }

  const { data, error } = await auth.supabase.rpc(
    "generate_teacher_enrollment_code",
    {
      p_batch_id: idParsed.data,
      p_expires_days: 7,
    }
  );

  if (error || !data) {
    const isMissingRpc =
      error?.code === "PGRST202" ||
      error?.message?.includes("schema cache") ||
      error?.message?.includes("Could not find the function");

    return {
      success: false,
      error: isMissingRpc
        ? "Teacher invitation database function is not installed yet. Run supabase/migrations/20261201000006_batch_teacher_access.sql in your Supabase SQL Editor."
        : error?.message ?? "Failed to generate teacher invitation code.",
    };
  }

  revalidatePath(`/batches/${batchId}`);
  return { success: true, data: { code: String(data) } };
}

export async function revokeBatchTeacherCodeAction(
  codeId: string,
  batchId: string
): Promise<ActionResult> {
  const auth = await getAuthorizedAdminForAction();
  if (!auth.ok) {
    return { success: false, error: auth.error };
  }

  const { error } = await auth.supabase
    .from("enrollment_codes")
    .update({ revoked_at: new Date().toISOString() })
    .eq("id", codeId)
    .eq("batch_id", batchId)
    .eq("institute_id", auth.instituteId)
    .is("used_at", null);

  if (error) {
    return { success: false, error: error.message };
  }

  revalidatePath(`/batches/${batchId}`);
  return { success: true };
}

export async function removeTeacherFromBatchAction(
  batchId: string,
  teacherId: string
): Promise<ActionResult> {
  const auth = await getAuthorizedAdminForAction();
  if (!auth.ok) {
    return { success: false, error: auth.error };
  }

  const { error } = await auth.supabase
    .from("batch_teachers")
    .update({ status: "removed" })
    .eq("batch_id", batchId)
    .eq("teacher_id", teacherId)
    .eq("institute_id", auth.instituteId)
    .eq("status", "active");

  if (error) {
    return { success: false, error: error.message };
  }

  await auth.supabase.from("audit_logs").insert({
    institute_id: auth.instituteId,
    actor_id: auth.userId,
    action: "batch.teacher_removed",
    entity_type: "batch_teachers",
    entity_id: batchId,
    metadata: { batch_id: batchId, teacher_id: teacherId },
  });

  revalidatePath(`/batches/${batchId}`);
  revalidatePath("/teacher/dashboard");
  return { success: true };
}

export async function redeemEnrollmentCodeAction(
  input: RedeemEnrollmentCodeInput
): Promise<ActionResult<{ role: string }>> {
  const parsed = redeemEnrollmentCodeSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Invalid enrollment code",
    };
  }

  const { isConfigured } = getSupabaseEnv();
  if (!isConfigured) {
    return { success: false, error: "Supabase is not configured." };
  }

  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return { success: false, error: "Please sign in first." };
  }

  const { data, error } = await supabase.rpc("redeem_enrollment_code", {
    p_code: parsed.data.code,
  });

  if (error) {
    return { success: false, error: error.message };
  }

  const role =
    data && typeof data === "object" && "role" in data
      ? String((data as { role: string }).role)
      : "student";

  revalidatePath("/onboarding");
  revalidatePath("/student");
  revalidatePath("/student/dashboard");
  revalidatePath("/teacher/dashboard");
  revalidatePath("/parent");
  revalidatePath("/dashboard");
  revalidatePath("/admin/dashboard");

  return { success: true, data: { role } };
}

export async function generateStudentBatchCodeAction(
  batchId: string
): Promise<ActionResult<{ code: string }>> {
  const idParsed = z.string().uuid("Invalid batch ID").safeParse(batchId);
  if (!idParsed.success) {
    return { success: false, error: "Invalid batch selected." };
  }

  const auth = await getAuthorizedAdminForAction();
  if (!auth.ok) {
    return { success: false, error: auth.error };
  }

  const { data, error } = await auth.supabase.rpc(
    "generate_student_batch_code",
    {
      p_batch_id: idParsed.data,
      p_expires_days: 30,
      p_max_uses: 100,
    }
  );

  if (error || !data) {
    const isMissingRpc =
      error?.code === "PGRST202" ||
      error?.message?.includes("schema cache") ||
      error?.message?.includes("Could not find the function");

    return {
      success: false,
      error: isMissingRpc
        ? "Student batch code RPC is not installed yet. Run supabase/migrations/20261201000009_student_batch_enrollment_flow.sql in your Supabase SQL Editor."
        : error?.message ?? "Failed to generate student enrollment code.",
    };
  }

  revalidatePath(`/batches/${batchId}`);
  return { success: true, data: { code: String(data) } };
}

export async function completeStudentBatchEnrollmentAction(
  input: StudentBatchEnrollmentInput
): Promise<ActionResult<{ studentId: string; batchId: string | null }>> {
  const parsed = studentBatchEnrollmentSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Invalid enrollment details",
    };
  }

  const { isConfigured } = getSupabaseEnv();
  if (!isConfigured) {
    return { success: false, error: "Supabase is not configured." };
  }

  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return { success: false, error: "Please sign in first." };
  }

  const v = parsed.data;
  const { data, error } = await supabase.rpc(
    "redeem_student_batch_enrollment",
    {
      p_code: v.code,
      p_full_name: v.fullName,
      p_class_grade: v.classGrade,
      p_phone: v.phone,
    }
  );

  if (error) {
    return { success: false, error: error.message };
  }

  const payload =
    data && typeof data === "object"
      ? (data as { student_id?: string; batch_id?: string | null })
      : {};

  revalidatePath("/onboarding");
  revalidatePath("/student");
  revalidatePath("/student/dashboard");
  revalidatePath("/student/batches");
  revalidatePath("/student/profile");
  revalidatePath("/students");
  revalidatePath("/batches");
  revalidatePath("/teacher/dashboard");
  revalidatePath("/admin/dashboard");

  return {
    success: true,
    data: {
      studentId: String(payload.student_id ?? ""),
      batchId: payload.batch_id ? String(payload.batch_id) : null,
    },
  };
}
