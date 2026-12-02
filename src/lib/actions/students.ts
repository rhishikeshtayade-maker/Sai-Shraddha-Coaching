"use server";

import { revalidatePath } from "next/cache";
import { getAuthorizedAdminForAction } from "@/lib/auth/session";
import {
  studentFormSchema,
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
