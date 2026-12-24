"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getAuthorizedAdminForAction } from "@/lib/auth/session";
import { classFormSchema, type ClassFormInput } from "@/lib/validations/class";
import type { ActionResult } from "@/lib/auth/actions";

const uuidSchema = z.string().uuid("Invalid identifier");

export async function createClassAction(
  input: ClassFormInput
): Promise<ActionResult<{ classId: string }>> {
  const parsed = classFormSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Invalid class details",
    };
  }

  const auth = await getAuthorizedAdminForAction();
  if (!auth.ok) {
    return { success: false, error: auth.error };
  }

  const v = parsed.data;
  const { data: created, error } = await auth.supabase
    .from("classes")
    .insert({
      institute_id: auth.instituteId,
      name: v.name,
      board: v.board,
      section: null,
      academic_year: v.academicYear,
      status: v.status,
    })
    .select("id")
    .single();

  if (error || !created) {
    if (error?.code === "23505") {
      return {
        success: false,
        error:
          "An active class with this name, education board, and academic year already exists.",
      };
    }
    return {
      success: false,
      error: error?.message ?? "Failed to create class.",
    };
  }

  await auth.supabase.from("audit_logs").insert({
    institute_id: auth.instituteId,
    actor_id: auth.userId,
    action: "class.created",
    entity_type: "classes",
    entity_id: created.id,
    metadata: {
      name: v.name,
      board: v.board,
      academic_year: v.academicYear,
    },
  });

  revalidatePath("/admin/classes");
  return { success: true, data: { classId: created.id } };
}

export async function updateClassAction(
  classId: string,
  input: ClassFormInput
): Promise<ActionResult> {
  if (!uuidSchema.safeParse(classId).success) {
    return { success: false, error: "Invalid class ID." };
  }

  const parsed = classFormSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Invalid class details",
    };
  }

  const auth = await getAuthorizedAdminForAction();
  if (!auth.ok) {
    return { success: false, error: auth.error };
  }

  const v = parsed.data;
  const { error } = await auth.supabase
    .from("classes")
    .update({
      name: v.name,
      board: v.board,
      section: null,
      academic_year: v.academicYear,
      status: v.status,
    })
    .eq("id", classId)
    .eq("institute_id", auth.instituteId)
    .is("deleted_at", null);

  if (error) {
    if (error.code === "23505") {
      return {
        success: false,
        error:
          "Another active class with this name, education board, and academic year already exists.",
      };
    }
    return { success: false, error: error.message };
  }

  if (v.status === "archived") {
    await auth.supabase
      .from("class_students")
      .update({ status: "removed" })
      .eq("class_id", classId)
      .eq("institute_id", auth.instituteId)
      .eq("status", "active");
  }

  await auth.supabase.from("audit_logs").insert({
    institute_id: auth.instituteId,
    actor_id: auth.userId,
    action: "class.updated",
    entity_type: "classes",
    entity_id: classId,
    metadata: { name: v.name, board: v.board, status: v.status },
  });

  revalidatePath("/admin/classes");
  revalidatePath(`/admin/classes/${classId}`);
  return { success: true };
}

export async function archiveClassAction(
  classId: string
): Promise<ActionResult> {
  if (!uuidSchema.safeParse(classId).success) {
    return { success: false, error: "Invalid class ID." };
  }

  const auth = await getAuthorizedAdminForAction();
  if (!auth.ok) {
    return { success: false, error: auth.error };
  }

  const { data: existing, error: fetchError } = await auth.supabase
    .from("classes")
    .select("id, name, status")
    .eq("id", classId)
    .eq("institute_id", auth.instituteId)
    .is("deleted_at", null)
    .single();

  if (fetchError || !existing) {
    return { success: false, error: "Class not found." };
  }

  if (existing.status === "archived") {
    return { success: false, error: "Class is already archived." };
  }

  const { error: archiveError } = await auth.supabase
    .from("classes")
    .update({ status: "archived" })
    .eq("id", classId)
    .eq("institute_id", auth.instituteId);

  if (archiveError) {
    return { success: false, error: archiveError.message };
  }

  await auth.supabase
    .from("class_students")
    .update({ status: "removed" })
    .eq("class_id", classId)
    .eq("institute_id", auth.instituteId)
    .eq("status", "active");

  await auth.supabase.from("audit_logs").insert({
    institute_id: auth.instituteId,
    actor_id: auth.userId,
    action: "class.archived",
    entity_type: "classes",
    entity_id: classId,
    metadata: { name: existing.name },
  });

  revalidatePath("/admin/classes");
  revalidatePath(`/admin/classes/${classId}`);
  return { success: true };
}

export async function assignStudentToClassAction(
  classId: string,
  studentId: string
): Promise<ActionResult> {
  if (
    !uuidSchema.safeParse(classId).success ||
    !uuidSchema.safeParse(studentId).success
  ) {
    return { success: false, error: "Invalid class or student ID." };
  }

  const auth = await getAuthorizedAdminForAction();
  if (!auth.ok) {
    return { success: false, error: auth.error };
  }

  const [{ data: cls }, { data: student }] = await Promise.all([
    auth.supabase
      .from("classes")
      .select("id, name, academic_year, status")
      .eq("id", classId)
      .eq("institute_id", auth.instituteId)
      .is("deleted_at", null)
      .maybeSingle(),
    auth.supabase
      .from("students")
      .select("id, full_name, status")
      .eq("id", studentId)
      .eq("institute_id", auth.instituteId)
      .is("deleted_at", null)
      .maybeSingle(),
  ]);

  if (!cls) {
    return { success: false, error: "Class not found." };
  }

  if (cls.status !== "active") {
    return {
      success: false,
      error: "Cannot add students to an archived class.",
    };
  }

  if (!student || student.status === "archived") {
    return {
      success: false,
      error: "Student not found or is archived.",
    };
  }

  const { error } = await auth.supabase.from("class_students").upsert(
    {
      institute_id: auth.instituteId,
      class_id: cls.id,
      student_id: student.id,
      academic_year: cls.academic_year,
      status: "active",
      assigned_at: new Date().toISOString(),
    },
    { onConflict: "class_id,student_id" }
  );

  if (error) {
    if (error.code === "23505") {
      return {
        success: false,
        error: `${student.full_name} is already assigned to another active class for academic year ${cls.academic_year}. Remove them from that class first.`,
      };
    }
    return { success: false, error: error.message };
  }

  await auth.supabase.from("audit_logs").insert({
    institute_id: auth.instituteId,
    actor_id: auth.userId,
    action: "class.student_assigned",
    entity_type: "class_students",
    entity_id: cls.id,
    metadata: { class_id: cls.id, student_id: student.id },
  });

  revalidatePath("/admin/classes");
  revalidatePath(`/admin/classes/${classId}`);
  return { success: true };
}

export async function removeStudentFromClassAction(
  classId: string,
  studentId: string
): Promise<ActionResult> {
  if (
    !uuidSchema.safeParse(classId).success ||
    !uuidSchema.safeParse(studentId).success
  ) {
    return { success: false, error: "Invalid class or student ID." };
  }

  const auth = await getAuthorizedAdminForAction();
  if (!auth.ok) {
    return { success: false, error: auth.error };
  }

  const { error } = await auth.supabase
    .from("class_students")
    .update({ status: "removed" })
    .eq("class_id", classId)
    .eq("student_id", studentId)
    .eq("institute_id", auth.instituteId)
    .eq("status", "active");

  if (error) {
    return { success: false, error: error.message };
  }

  await auth.supabase.from("audit_logs").insert({
    institute_id: auth.instituteId,
    actor_id: auth.userId,
    action: "class.student_removed",
    entity_type: "class_students",
    entity_id: classId,
    metadata: { class_id: classId, student_id: studentId },
  });

  revalidatePath("/admin/classes");
  revalidatePath(`/admin/classes/${classId}`);
  return { success: true };
}

export async function assignBatchToClassAction(
  classId: string,
  batchId: string
): Promise<ActionResult> {
  if (
    !uuidSchema.safeParse(classId).success ||
    !uuidSchema.safeParse(batchId).success
  ) {
    return { success: false, error: "Invalid class or batch ID." };
  }

  const auth = await getAuthorizedAdminForAction();
  if (!auth.ok) {
    return { success: false, error: auth.error };
  }

  const [{ data: cls }, { data: batch }] = await Promise.all([
    auth.supabase
      .from("classes")
      .select("id, name, status")
      .eq("id", classId)
      .eq("institute_id", auth.instituteId)
      .is("deleted_at", null)
      .maybeSingle(),
    auth.supabase
      .from("batches")
      .select("id, name, class_id")
      .eq("id", batchId)
      .eq("institute_id", auth.instituteId)
      .is("deleted_at", null)
      .maybeSingle(),
  ]);

  if (!cls) {
    return { success: false, error: "Academic class not found." };
  }

  if (cls.status !== "active") {
    return {
      success: false,
      error: "Cannot assign batches to an archived class.",
    };
  }

  if (!batch) {
    return { success: false, error: "Batch not found in your institute." };
  }

  if (batch.class_id === cls.id) {
    return {
      success: false,
      error: `${batch.name} is already assigned to ${cls.name}.`,
    };
  }

  const { error } = await auth.supabase
    .from("batches")
    .update({ class_id: cls.id })
    .eq("id", batch.id)
    .eq("institute_id", auth.instituteId);

  if (error) {
    return { success: false, error: error.message };
  }

  await auth.supabase.from("audit_logs").insert({
    institute_id: auth.instituteId,
    actor_id: auth.userId,
    action: "class.batch_assigned",
    entity_type: "batches",
    entity_id: batch.id,
    metadata: { class_id: cls.id, batch_id: batch.id },
  });

  revalidatePath("/admin/classes");
  revalidatePath(`/admin/classes/${classId}`);
  if (batch.class_id) {
    revalidatePath(`/admin/classes/${batch.class_id}`);
  }
  revalidatePath("/batches");
  revalidatePath(`/batches/${batch.id}`);
  return { success: true };
}

export async function removeBatchFromClassAction(
  classId: string,
  batchId: string
): Promise<ActionResult> {
  if (
    !uuidSchema.safeParse(classId).success ||
    !uuidSchema.safeParse(batchId).success
  ) {
    return { success: false, error: "Invalid class or batch ID." };
  }

  const auth = await getAuthorizedAdminForAction();
  if (!auth.ok) {
    return { success: false, error: auth.error };
  }

  const { error } = await auth.supabase
    .from("batches")
    .update({ class_id: null })
    .eq("id", batchId)
    .eq("class_id", classId)
    .eq("institute_id", auth.instituteId);

  if (error) {
    return { success: false, error: error.message };
  }

  await auth.supabase.from("audit_logs").insert({
    institute_id: auth.instituteId,
    actor_id: auth.userId,
    action: "class.batch_removed",
    entity_type: "batches",
    entity_id: batchId,
    metadata: { class_id: classId, batch_id: batchId },
  });

  revalidatePath("/admin/classes");
  revalidatePath(`/admin/classes/${classId}`);
  revalidatePath("/batches");
  revalidatePath(`/batches/${batchId}`);
  return { success: true };
}

const deleteClassInputSchema = z.object({
  classId: uuidSchema,
  confirmationName: z.string().trim().min(1, "Class name confirmation is required"),
});

export async function deleteClassAction(input: {
  classId: string;
  confirmationName: string;
}): Promise<
  ActionResult<{
    mode: "hard_delete" | "soft_delete";
    removedEnrollments: number;
    preservedBatches: number;
    preservedAttendanceSessions: number;
    preservedTests: number;
    preservedFeeStructures: number;
  }>
> {
  const parsed = deleteClassInputSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Invalid class deletion request",
    };
  }

  const auth = await getAuthorizedAdminForAction();
  if (!auth.ok) {
    return { success: false, error: auth.error };
  }

  const { classId, confirmationName } = parsed.data;
  const { data, error } = await auth.supabase.rpc("delete_class_safely", {
    p_class_id: classId,
    p_confirmation_name: confirmationName,
  });

  if (error || !data) {
    return {
      success: false,
      error: error?.message ?? "Failed to delete class.",
    };
  }

  const res = data as {
    mode?: "hard_delete" | "soft_delete";
    removed_enrollments?: number;
    preserved_batches?: number;
    preserved_attendance_sessions?: number;
    preserved_tests?: number;
    preserved_fee_structures?: number;
  };

  revalidatePath("/admin/classes");
  revalidatePath(`/admin/classes/${classId}`);
  revalidatePath("/admin/dashboard");
  revalidatePath("/batches");
  revalidatePath("/students");
  revalidatePath("/student/dashboard");
  revalidatePath("/admin/fees");
  revalidatePath("/admin/tests");

  return {
    success: true,
    data: {
      mode: res.mode ?? "soft_delete",
      removedEnrollments: res.removed_enrollments ?? 0,
      preservedBatches: res.preserved_batches ?? 0,
      preservedAttendanceSessions: res.preserved_attendance_sessions ?? 0,
      preservedTests: res.preserved_tests ?? 0,
      preservedFeeStructures: res.preserved_fee_structures ?? 0,
    },
  };
}
