"use server";

import { revalidatePath } from "next/cache";
import {
  getAuthorizedAdminForAction,
  getAuthorizedAttendanceActor,
} from "@/lib/auth/session";
import {
  correctAttendanceSchema,
  submitAttendanceSchema,
  type CorrectAttendanceInput,
  type SubmitAttendanceInput,
} from "@/lib/validations/attendance";
import type { ActionResult } from "@/lib/auth/actions";

export interface SubmitAttendanceResultData {
  sessionId: string;
  totalStudents: number;
  presentCount: number;
  absentCount: number;
}

export async function submitBatchAttendanceAction(
  input: SubmitAttendanceInput
): Promise<ActionResult<SubmitAttendanceResultData>> {
  const parsed = submitAttendanceSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Invalid attendance submission",
    };
  }

  const auth = await getAuthorizedAttendanceActor();
  if (!auth.ok) {
    return { success: false, error: auth.error };
  }

  const v = parsed.data;
  const rpcRecords = v.records.map((r) => ({
    student_id: r.studentId,
    status: r.status,
    remarks: r.remarks || null,
  }));

  const { data, error } = await auth.supabase.rpc("submit_batch_attendance", {
    p_batch_id: v.batchId,
    p_attendance_date: v.attendanceDate,
    p_records: rpcRecords,
  });

  if (error || !data) {
    return {
      success: false,
      error: error?.message ?? "Failed to save attendance.",
    };
  }

  const resultObj = data as {
    session_id: string;
    total_students: number;
    present_count: number;
    absent_count: number;
  };

  revalidatePath(`/teacher/batches/${v.batchId}`);
  revalidatePath(`/teacher/batches/${v.batchId}/attendance`);
  revalidatePath("/teacher/dashboard");
  revalidatePath("/admin/attendance");
  revalidatePath("/admin/dashboard");
  revalidatePath("/student/attendance");
  revalidatePath("/student/dashboard");

  return {
    success: true,
    data: {
      sessionId: resultObj.session_id,
      totalStudents: resultObj.total_students,
      presentCount: resultObj.present_count,
      absentCount: resultObj.absent_count,
    },
  };
}

export async function correctAttendanceRecordAction(
  input: CorrectAttendanceInput
): Promise<ActionResult> {
  const parsed = correctAttendanceSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Invalid correction data",
    };
  }

  const auth = await getAuthorizedAdminForAction();
  if (!auth.ok) {
    return { success: false, error: auth.error };
  }

  const v = parsed.data;

  const { data: existing, error: fetchError } = await auth.supabase
    .from("attendance_records")
    .select("id, status, remarks")
    .eq("attendance_session_id", v.sessionId)
    .eq("student_id", v.studentId)
    .eq("institute_id", auth.instituteId)
    .maybeSingle();

  if (fetchError || !existing) {
    return { success: false, error: "Attendance record not found." };
  }

  const { error: updateError } = await auth.supabase
    .from("attendance_records")
    .update({
      status: v.status,
      remarks: v.remarks || null,
    })
    .eq("id", existing.id)
    .eq("institute_id", auth.instituteId);

  if (updateError) {
    return { success: false, error: updateError.message };
  }

  await auth.supabase
    .from("attendance_sessions")
    .update({ status: "corrected" })
    .eq("id", v.sessionId)
    .eq("institute_id", auth.instituteId);

  await auth.supabase.from("audit_logs").insert({
    institute_id: auth.instituteId,
    actor_id: auth.userId,
    action: "attendance.corrected",
    entity_type: "attendance_records",
    entity_id: existing.id,
    metadata: {
      session_id: v.sessionId,
      student_id: v.studentId,
      old_status: existing.status,
      new_status: v.status,
    },
  });

  revalidatePath("/admin/attendance");
  revalidatePath(`/admin/attendance/${v.sessionId}`);
  revalidatePath("/student/attendance");
  revalidatePath("/student/dashboard");

  return { success: true };
}
