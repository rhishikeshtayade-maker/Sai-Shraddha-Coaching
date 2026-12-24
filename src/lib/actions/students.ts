"use server";

import { revalidatePath } from "next/cache";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import { getAuthorizedAdminForAction } from "@/lib/auth/session";
import { getSupabaseEnv } from "@/lib/supabase/env";
import {
  permanentDeleteStudentSchema,
  studentFormSchema,
  type PermanentDeleteStudentInput,
  type StudentFormInput,
} from "@/lib/validations/student";
import type { ActionResult } from "@/lib/auth/actions";

export async function createStudentAction(
  input: StudentFormInput
): Promise<ActionResult<{ studentId: string }>> {
  const parsed = studentFormSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Invalid student details",
    };
  }

  const auth = await getAuthorizedAdminForAction();
  if (!auth.ok) {
    return { success: false, error: auth.error };
  }

  const v = parsed.data;

  const { data: studentId, error } = await auth.supabase.rpc(
    "create_student_with_parent",
    {
      p_full_name: v.fullName,
      p_class_grade: v.classGrade,
      p_parent_name: v.parentName,
      p_parent_phone: v.parentPhone,
      p_admission_date: v.admissionDate,
      p_school: v.school || null,
      p_student_phone: v.studentPhone || null,
      p_parent_email: v.parentEmail || null,
      p_address: v.address || null,
      p_photo_url: v.photoUrl || null,
      p_notes: v.notes || null,
      p_status: v.status,
    }
  );

  if (error) {
    if (error.code === "23505") {
      return {
        success: false,
        error:
          "An active or inactive student with the same name and parent phone already exists.",
      };
    }
    return { success: false, error: error.message };
  }

  revalidatePath("/students");
  revalidatePath("/dashboard");

  return { success: true, data: { studentId: String(studentId) } };
}

export async function updateStudentAction(
  studentId: string,
  input: StudentFormInput
): Promise<ActionResult> {
  const parsed = studentFormSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Invalid student details",
    };
  }

  const auth = await getAuthorizedAdminForAction();
  if (!auth.ok) {
    return { success: false, error: auth.error };
  }

  const v = parsed.data;

  const { data: existing, error: fetchError } = await auth.supabase
    .from("students")
    .select("id")
    .eq("id", studentId)
    .eq("institute_id", auth.instituteId)
    .is("deleted_at", null)
    .single();

  if (fetchError || !existing) {
    return { success: false, error: "Student record not found." };
  }

  const { error: updateError } = await auth.supabase
    .from("students")
    .update({
      full_name: v.fullName,
      class_grade: v.classGrade,
      school: v.school || null,
      student_phone: v.studentPhone || null,
      parent_name: v.parentName,
      parent_phone: v.parentPhone,
      parent_email: v.parentEmail || null,
      address: v.address || null,
      admission_date: v.admissionDate,
      photo_url: v.photoUrl || null,
      notes: v.notes || null,
      status: v.status,
    })
    .eq("id", studentId)
    .eq("institute_id", auth.instituteId);

  if (updateError) {
    if (updateError.code === "23505") {
      return {
        success: false,
        error:
          "Another student with the same name and parent phone already exists.",
      };
    }
    return { success: false, error: updateError.message };
  }

  // If student was archived via edit form, release active batch seats
  if (v.status === "archived") {
    await auth.supabase
      .from("batch_students")
      .update({ status: "removed" })
      .eq("student_id", studentId)
      .eq("institute_id", auth.instituteId)
      .eq("status", "active");
  }

  await auth.supabase.from("audit_logs").insert({
    institute_id: auth.instituteId,
    actor_id: auth.userId,
    action: "student.updated",
    entity_type: "students",
    entity_id: studentId,
    metadata: { full_name: v.fullName, status: v.status },
  });

  revalidatePath("/students");
  revalidatePath(`/students/${studentId}`);
  revalidatePath("/batches");
  revalidatePath("/dashboard");

  return { success: true };
}

export async function archiveStudentAction(
  studentId: string
): Promise<ActionResult> {
  const auth = await getAuthorizedAdminForAction();
  if (!auth.ok) {
    return { success: false, error: auth.error };
  }

  const { data: student, error: fetchError } = await auth.supabase
    .from("students")
    .select("id, full_name, status")
    .eq("id", studentId)
    .eq("institute_id", auth.instituteId)
    .is("deleted_at", null)
    .single();

  if (fetchError || !student) {
    return { success: false, error: "Student not found." };
  }

  if (student.status === "archived") {
    return { success: false, error: "Student is already archived." };
  }

  const { error: archiveError } = await auth.supabase
    .from("students")
    .update({ status: "archived" })
    .eq("id", studentId)
    .eq("institute_id", auth.instituteId);

  if (archiveError) {
    return { success: false, error: archiveError.message };
  }

  // Remove active batch enrollments so capacity is freed
  await auth.supabase
    .from("batch_students")
    .update({ status: "removed" })
    .eq("student_id", studentId)
    .eq("institute_id", auth.instituteId)
    .eq("status", "active");

  await auth.supabase.from("audit_logs").insert({
    institute_id: auth.instituteId,
    actor_id: auth.userId,
    action: "student.archived",
    entity_type: "students",
    entity_id: studentId,
    metadata: { full_name: student.full_name },
  });

  revalidatePath("/students");
  revalidatePath(`/students/${studentId}`);
  revalidatePath("/batches");
  revalidatePath("/dashboard");

  return { success: true };
}

export async function permanentlyDeleteStudentAction(
  input: PermanentDeleteStudentInput
): Promise<ActionResult<{ deletionEventId?: string }>> {
  const parsed = permanentDeleteStudentSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Invalid deletion request",
    };
  }

  const auth = await getAuthorizedAdminForAction();
  if (!auth.ok) {
    return { success: false, error: auth.error };
  }

  const { studentId, confirmStudentCode } = parsed.data;

  // Fetch target student strictly scoped to the authenticated admin's institute
  const { data: student, error: fetchError } = await auth.supabase
    .from("students")
    .select("id, student_code, profile_id")
    .eq("id", studentId)
    .eq("institute_id", auth.instituteId)
    .maybeSingle();

  if (fetchError || !student) {
    return {
      success: false,
      error: "Student not found in your institute.",
    };
  }

  if (confirmStudentCode.trim() !== student.student_code) {
    return {
      success: false,
      error: "Entered Student ID does not match.",
    };
  }

  // If student has a linked Supabase Auth account, verify role & delete Auth user first
  if (student.profile_id) {
    const { data: linkedProfile } = await auth.supabase
      .from("profiles")
      .select("id, role, institute_id")
      .eq("id", student.profile_id)
      .maybeSingle();

    if (linkedProfile) {
      if (
        linkedProfile.role !== "student" ||
        linkedProfile.institute_id !== auth.instituteId
      ) {
        return {
          success: false,
          error:
            "Linked account is not a student profile in your institute. Deletion aborted.",
        };
      }

      const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ?? "";
      const { url } = getSupabaseEnv();

      if (!serviceRoleKey || !url) {
        return {
          success: false,
          error:
            "Server administrative key (SUPABASE_SERVICE_ROLE_KEY) is not configured. Cannot delete student authentication account.",
        };
      }

      const adminClient = createAdminClient(url, serviceRoleKey, {
        auth: { autoRefreshToken: false, persistSession: false },
      });

      const { error: authDeleteError } =
        await adminClient.auth.admin.deleteUser(student.profile_id);

      if (
        authDeleteError &&
        authDeleteError.status !== 404 &&
        !authDeleteError.message.toLowerCase().includes("not found")
      ) {
        return {
          success: false,
          error: `Failed to delete student authentication account: ${authDeleteError.message}`,
        };
      }
    }
  }

  // Atomically delete student record, cascaded student data, orphaned parents,
  // and log a minimal non-identifying audit event.
  const { data: rpcResult, error: rpcError } = await auth.supabase.rpc(
    "permanently_delete_student",
    {
      p_student_id: studentId,
      p_expected_student_code: confirmStudentCode.trim(),
    }
  );

  if (rpcError) {
    return {
      success: false,
      error: rpcError.message || "Failed to permanently delete student.",
    };
  }

  revalidatePath("/students");
  revalidatePath(`/students/${studentId}`);
  revalidatePath("/admin/dashboard");
  revalidatePath("/admin/classes");
  revalidatePath("/batches");
  revalidatePath("/admin/attendance");
  revalidatePath("/admin/tests");
  revalidatePath("/dashboard");

  const resObj = (rpcResult ?? {}) as { deletion_event_id?: string };
  return {
    success: true,
    data: { deletionEventId: resObj.deletion_event_id },
  };
}
