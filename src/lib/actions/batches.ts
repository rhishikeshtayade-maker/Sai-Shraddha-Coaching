"use server";

import { revalidatePath } from "next/cache";
import { getAuthorizedAdminForAction } from "@/lib/auth/session";
import { batchFormSchema, type BatchFormInput } from "@/lib/validations/batch";
import type { ActionResult } from "@/lib/auth/actions";

async function resolveSubjectId(
  supabase: Extract<
    Awaited<ReturnType<typeof getAuthorizedAdminForAction>>,
    { ok: true }
  >["supabase"],
  instituteId: string,
  subjectName: string
): Promise<{ subjectId: string | null; error?: string }> {
  const normalized = subjectName.trim();

  const { data: existing } = await supabase
    .from("subjects")
    .select("id")
    .eq("institute_id", instituteId)
    .ilike("name", normalized)
    .is("deleted_at", null)
    .limit(1)
    .maybeSingle();

  if (existing?.id) {
    return { subjectId: existing.id };
  }

  const { data: created, error } = await supabase
    .from("subjects")
    .insert({ institute_id: instituteId, name: normalized })
    .select("id")
    .single();

  if (error || !created) {
    return {
      subjectId: null,
      error: error?.message ?? "Failed to create subject.",
    };
  }

  return { subjectId: created.id };
}

export async function createBatchAction(
  input: BatchFormInput
): Promise<ActionResult<{ batchId: string }>> {
  const parsed = batchFormSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Invalid batch details",
    };
  }

  const auth = await getAuthorizedAdminForAction();
  if (!auth.ok) {
    return { success: false, error: auth.error };
  }

  const v = parsed.data;
  const { subjectId, error: subjectError } = await resolveSubjectId(
    auth.supabase,
    auth.instituteId,
    v.subjectName
  );

  if (!subjectId) {
    return { success: false, error: subjectError ?? "Subject resolution failed" };
  }

  const capacityNum = v.capacity ? Number(v.capacity) : null;
  const classIdValue = v.classId ? v.classId : null;

  if (classIdValue) {
    const { data: cls } = await auth.supabase
      .from("classes")
      .select("id")
      .eq("id", classIdValue)
      .eq("institute_id", auth.instituteId)
      .is("deleted_at", null)
      .maybeSingle();

    if (!cls) {
      return { success: false, error: "Selected academic class not found." };
    }
  }

  const { data: batch, error } = await auth.supabase
    .from("batches")
    .insert({
      institute_id: auth.instituteId,
      subject_id: subjectId,
      class_id: classIdValue,
      name: v.name,
      class_grade: v.classGrade,
      days_of_week: v.daysOfWeek,
      start_time: v.startTime,
      end_time: v.endTime,
      room: v.room || null,
      capacity: capacityNum,
      status: v.status,
    })
    .select("id")
    .single();

  if (error || !batch) {
    if (error?.code === "23505") {
      return {
        success: false,
        error: "A batch with this name already exists in your institute.",
      };
    }
    return {
      success: false,
      error: error?.message ?? "Failed to create batch.",
    };
  }

  await auth.supabase.from("audit_logs").insert({
    institute_id: auth.instituteId,
    actor_id: auth.userId,
    action: "batch.created",
    entity_type: "batches",
    entity_id: batch.id,
    metadata: { name: v.name, class_grade: v.classGrade, subject: v.subjectName },
  });

  revalidatePath("/batches");
  revalidatePath("/admin/classes");
  if (classIdValue) {
    revalidatePath(`/admin/classes/${classIdValue}`);
  }
  revalidatePath("/dashboard");
  revalidatePath("/admin/dashboard");

  return { success: true, data: { batchId: batch.id } };
}

export async function updateBatchAction(
  batchId: string,
  input: BatchFormInput
): Promise<ActionResult> {
  const parsed = batchFormSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Invalid batch details",
    };
  }

  const auth = await getAuthorizedAdminForAction();
  if (!auth.ok) {
    return { success: false, error: auth.error };
  }

  const v = parsed.data;
  const capacityNum = v.capacity ? Number(v.capacity) : null;

  if (capacityNum !== null) {
    const { count } = await auth.supabase
      .from("batch_students")
      .select("id", { count: "exact", head: true })
      .eq("batch_id", batchId)
      .eq("institute_id", auth.instituteId)
      .eq("status", "active");

    if (typeof count === "number" && capacityNum < count) {
      return {
        success: false,
        error: `Capacity cannot be lower than currently enrolled students (${count}).`,
      };
    }
  }

  const { subjectId, error: subjectError } = await resolveSubjectId(
    auth.supabase,
    auth.instituteId,
    v.subjectName
  );

  if (!subjectId) {
    return { success: false, error: subjectError ?? "Subject resolution failed" };
  }

  const classIdValue = v.classId ? v.classId : null;

  if (classIdValue) {
    const { data: cls } = await auth.supabase
      .from("classes")
      .select("id")
      .eq("id", classIdValue)
      .eq("institute_id", auth.instituteId)
      .is("deleted_at", null)
      .maybeSingle();

    if (!cls) {
      return { success: false, error: "Selected academic class not found." };
    }
  }

  const { error } = await auth.supabase
    .from("batches")
    .update({
      subject_id: subjectId,
      class_id: classIdValue,
      name: v.name,
      class_grade: v.classGrade,
      days_of_week: v.daysOfWeek,
      start_time: v.startTime,
      end_time: v.endTime,
      room: v.room || null,
      capacity: capacityNum,
      status: v.status,
    })
    .eq("id", batchId)
    .eq("institute_id", auth.instituteId);

  if (error) {
    if (error.code === "23505") {
      return {
        success: false,
        error: "Another batch with this name already exists.",
      };
    }
    return { success: false, error: error.message };
  }

  await auth.supabase.from("audit_logs").insert({
    institute_id: auth.instituteId,
    actor_id: auth.userId,
    action: "batch.updated",
    entity_type: "batches",
    entity_id: batchId,
    metadata: { name: v.name, status: v.status },
  });

  revalidatePath("/batches");
  revalidatePath(`/batches/${batchId}`);
  revalidatePath("/admin/classes");
  if (classIdValue) {
    revalidatePath(`/admin/classes/${classIdValue}`);
  }
  revalidatePath("/dashboard");
  revalidatePath("/admin/dashboard");

  return { success: true };
}

export async function enrollStudentInBatchAction(
  batchId: string,
  studentId: string
): Promise<ActionResult> {
  const auth = await getAuthorizedAdminForAction();
  if (!auth.ok) {
    return { success: false, error: auth.error };
  }

  const { error } = await auth.supabase.rpc("enroll_student_in_batch", {
    p_batch_id: batchId,
    p_student_id: studentId,
  });

  if (error) {
    return { success: false, error: error.message };
  }

  revalidatePath("/batches");
  revalidatePath(`/batches/${batchId}`);
  revalidatePath(`/students/${studentId}`);
  revalidatePath("/students");

  return { success: true };
}

export async function removeStudentFromBatchAction(
  batchId: string,
  studentId: string
): Promise<ActionResult> {
  const auth = await getAuthorizedAdminForAction();
  if (!auth.ok) {
    return { success: false, error: auth.error };
  }

  const { error } = await auth.supabase
    .from("batch_students")
    .update({ status: "removed" })
    .eq("batch_id", batchId)
    .eq("student_id", studentId)
    .eq("institute_id", auth.instituteId)
    .eq("status", "active");

  if (error) {
    return { success: false, error: error.message };
  }

  await auth.supabase.from("audit_logs").insert({
    institute_id: auth.instituteId,
    actor_id: auth.userId,
    action: "batch.student_removed",
    entity_type: "batch_students",
    entity_id: batchId,
    metadata: { batch_id: batchId, student_id: studentId },
  });

  revalidatePath("/batches");
  revalidatePath(`/batches/${batchId}`);
  revalidatePath(`/students/${studentId}`);
  revalidatePath("/students");

  return { success: true };
}
