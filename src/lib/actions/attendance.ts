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
import { buildAttendanceNotification } from "@/lib/notifications/attendance-notifications";
import { dispatchWebPushNotifications } from "@/lib/notifications/web-push";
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

  // Best-effort in-app notifications for students with linked auth profiles.
  // Never fail the attendance save if notification delivery errors occur.
  try {
    const studentIds = Array.from(new Set(v.records.map((r) => r.studentId)));
    if (studentIds.length > 0) {
      const [{ data: batchRow }, { data: studentRows, error: studentErr }] =
        await Promise.all([
          auth.supabase
            .from("batches")
            .select("name")
            .eq("id", v.batchId)
            .eq("institute_id", auth.instituteId)
            .maybeSingle(),
          auth.supabase
            .from("students")
            .select("id, profile_id")
            .in("id", studentIds)
            .eq("institute_id", auth.instituteId)
            .not("profile_id", "is", null),
        ]);

      if (studentErr) {
        console.error(
          "[attendance:notifications] failed to resolve linked students:",
          studentErr.code,
          studentErr.message
        );
      } else if (studentRows && studentRows.length > 0) {
        const profileByStudent = new Map(
          studentRows
            .filter((s) => Boolean(s.profile_id))
            .map((s) => [s.id as string, s.profile_id as string])
        );

        const notificationRows = v.records
          .map((r) => {
            const recipientProfileId = profileByStudent.get(r.studentId);
            if (!recipientProfileId) return null;
            const built = buildAttendanceNotification({
              sessionId: resultObj.session_id,
              attendanceDate: v.attendanceDate,
              status: r.status,
              batchName: batchRow?.name ?? null,
            });
            return {
              institute_id: auth.instituteId,
              recipient_profile_id: recipientProfileId,
              ...built,
            };
          })
          .filter((row): row is NonNullable<typeof row> => row !== null);

        if (notificationRows.length > 0) {
          const { error: notifError } = await auth.supabase
            .from("notifications")
            .upsert(notificationRows, {
              onConflict: "recipient_profile_id,dedupe_key",
              ignoreDuplicates: true,
            });

          if (notifError) {
            console.error(
              "[attendance:notifications] failed to insert notifications:",
              notifError.code,
              notifError.message
            );
          }

          await dispatchWebPushNotifications(
            auth.supabase,
            notificationRows.map((row) => ({
              recipientProfileId: row.recipient_profile_id,
              title: row.title,
              body: row.message,
              url: row.link_url,
            })),
            "attendance.submit"
          );
        }
      }
    }
  } catch (err) {
    console.error("[attendance:notifications] unexpected error:", err);
  }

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

  // Best-effort notification when an admin corrects a student's attendance status.
  if (existing.status !== v.status) {
    try {
      const [{ data: studentRow }, { data: sessionRow }] = await Promise.all([
        auth.supabase
          .from("students")
          .select("profile_id")
          .eq("id", v.studentId)
          .eq("institute_id", auth.instituteId)
          .maybeSingle(),
        auth.supabase
          .from("attendance_sessions")
          .select("attendance_date, batch_id")
          .eq("id", v.sessionId)
          .eq("institute_id", auth.instituteId)
          .maybeSingle(),
      ]);

      if (studentRow?.profile_id && sessionRow?.attendance_date) {
        const { data: batchRow } = sessionRow.batch_id
          ? await auth.supabase
              .from("batches")
              .select("name")
              .eq("id", sessionRow.batch_id)
              .eq("institute_id", auth.instituteId)
              .maybeSingle()
          : { data: null };

        const built = buildAttendanceNotification({
          sessionId: v.sessionId,
          attendanceDate: sessionRow.attendance_date,
          status: v.status,
          batchName: batchRow?.name ?? null,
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
            "[attendance:notifications] correction insert failed:",
            notifError.code,
            notifError.message
          );
        }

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
          "attendance.correct"
        );
      }
    } catch (err) {
      console.error("[attendance:notifications] correction unexpected error:", err);
    }
  }

  revalidatePath("/admin/attendance");
  revalidatePath(`/admin/attendance/${v.sessionId}`);
  revalidatePath("/admin/dashboard");
  revalidatePath("/student/attendance");
  revalidatePath("/student/dashboard");

  return { success: true };
}
