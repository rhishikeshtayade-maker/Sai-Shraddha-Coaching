"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  getAuthContext,
  getAuthorizedAttendanceActor,
} from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import {
  createTestSchema,
  offlineMarksEntrySchema,
  scheduleTestSchema,
  testQuestionSchema,
  type CreateTestInput,
  type OfflineMarksEntryInput,
  type OptionKey,
  type ScheduleTestInput,
  type TestQuestionInput,
} from "@/lib/validations/tests";
import type { ActionResult } from "@/lib/auth/actions";

const STORAGE_BUCKET = "test-question-images";

async function assertTestStaffAccess(
  testId: string
): Promise<
  | {
      ok: true;
      supabase: Awaited<ReturnType<typeof createClient>>;
      userId: string;
      instituteId: string;
      role: "admin" | "tutor";
      test: {
        id: string;
        title: string;
        batch_id: string;
        class_id: string;
        status: string;
        test_type: string;
        total_marks: number;
        passing_marks: number;
        total_questions: number;
      };
    }
  | { ok: false; error: string }
> {
  if (!z.string().uuid().safeParse(testId).success) {
    return { ok: false, error: "Invalid test ID." };
  }

  const auth = await getAuthorizedAttendanceActor();
  if (!auth.ok) return auth;

  const { data: test, error } = await auth.supabase
    .from("tests")
    .select(
      "id, title, batch_id, class_id, status, test_type, total_marks, passing_marks, total_questions"
    )
    .eq("id", testId)
    .eq("institute_id", auth.instituteId)
    .is("deleted_at", null)
    .maybeSingle();

  if (error || !test) {
    return { ok: false, error: "Test not found in your institute." };
  }

  if (auth.role === "tutor") {
    const { data: assigned } = await auth.supabase.rpc(
      "is_tutor_assigned_to_batch",
      { p_batch_id: test.batch_id }
    );
    if (!assigned) {
      return {
        ok: false,
        error: "You are not authorized to manage tests for this batch.",
      };
    }
  }

  return {
    ok: true,
    supabase: auth.supabase,
    userId: auth.userId,
    instituteId: auth.instituteId,
    role: auth.role,
    test,
  };
}

function revalidateTestPaths(testId?: string) {
  revalidatePath("/teacher/tests");
  revalidatePath("/teacher/dashboard");
  revalidatePath("/admin/tests");
  revalidatePath("/admin/dashboard");
  revalidatePath("/student/tests");
  revalidatePath("/student/dashboard");
  if (testId) {
    revalidatePath(`/teacher/tests/${testId}`);
    revalidatePath(`/admin/tests/${testId}`);
    revalidatePath(`/student/tests/${testId}`);
  }
}

async function assertBatchClassAndTutorOwnership(params: {
  supabase: Awaited<ReturnType<typeof import("@/lib/supabase/server").createClient>>;
  instituteId: string;
  role: string;
  batchId: string;
  classId: string;
  forbiddenMessage: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const { data: batch } = await params.supabase
    .from("batches")
    .select("id, class_id, status")
    .eq("id", params.batchId)
    .eq("institute_id", params.instituteId)
    .is("deleted_at", null)
    .maybeSingle();

  if (!batch) {
    return { ok: false, error: "Selected batch was not found." };
  }
  if (batch.class_id !== params.classId) {
    return {
      ok: false,
      error: "Selected batch does not belong to the selected academic class.",
    };
  }

  if (params.role === "tutor") {
    const { data: assigned } = await params.supabase.rpc(
      "is_tutor_assigned_to_batch",
      { p_batch_id: batch.id }
    );
    if (!assigned) {
      return {
        ok: false,
        error: params.forbiddenMessage,
      };
    }
  }

  return { ok: true };
}

export async function createTestAction(
  input: CreateTestInput
): Promise<ActionResult<{ testId: string }>> {
  const parsed = createTestSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Invalid test details",
    };
  }

  const auth = await getAuthorizedAttendanceActor();
  if (!auth.ok) return { success: false, error: auth.error };

  const v = parsed.data;

  const batchCheck = await assertBatchClassAndTutorOwnership({
    supabase: auth.supabase,
    instituteId: auth.instituteId,
    role: auth.role,
    batchId: v.batchId,
    classId: v.classId,
    forbiddenMessage: "You can only create tests for your assigned batches.",
  });
  if (!batchCheck.ok) {
    return { success: false, error: batchCheck.error };
  }

  const { data: created, error } = await auth.supabase
    .from("tests")
    .insert({
      institute_id: auth.instituteId,
      title: v.title,
      description: v.description || null,
      instructions: v.instructions || null,
      class_id: v.classId,
      batch_id: v.batchId,
      subject: v.subject,
      chapter: v.chapter || null,
      test_type: v.testType,
      duration_minutes: v.durationMinutes,
      total_marks: v.testType === "offline_exam" ? v.totalMarks : 0,
      passing_marks: v.passingMarks,
      negative_marking_enabled: v.negativeMarkingEnabled,
      negative_marks: v.negativeMarkingEnabled ? v.negativeMarks : 0,
      max_attempts: v.testType === "online_mcq" ? v.maxAttempts : 1,
      starts_at: v.startsAt ? new Date(v.startsAt).toISOString() : null,
      ends_at: v.endsAt ? new Date(v.endsAt).toISOString() : null,
      exam_date: v.examDate || null,
      result_publish_mode: v.resultPublishMode,
      status: "draft",
      created_by: auth.userId,
    })
    .select("id")
    .single();

  if (error || !created) {
    return {
      success: false,
      error: error?.message ?? "Failed to create test.",
    };
  }

  await auth.supabase.from("audit_logs").insert({
    institute_id: auth.instituteId,
    actor_id: auth.userId,
    action: "test.created",
    entity_type: "tests",
    entity_id: created.id,
    metadata: { title: v.title, test_type: v.testType, batch_id: v.batchId },
  });

  revalidateTestPaths(created.id);
  return { success: true, data: { testId: created.id } };
}

export async function updateTestDetailsAction(
  testId: string,
  input: CreateTestInput
): Promise<ActionResult> {
  const parsed = createTestSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Invalid test settings",
    };
  }

  const access = await assertTestStaffAccess(testId);
  if (!access.ok) return { success: false, error: access.error };

  const v = parsed.data;
  const batchCheck = await assertBatchClassAndTutorOwnership({
    supabase: access.supabase,
    instituteId: access.instituteId,
    role: access.role,
    batchId: v.batchId,
    classId: v.classId,
    forbiddenMessage: "You can only assign tests to your assigned batches.",
  });
  if (!batchCheck.ok) {
    return { success: false, error: batchCheck.error };
  }

  const { count: attemptCount } = await access.supabase
    .from("test_attempts")
    .select("id", { count: "exact", head: true })
    .eq("test_id", testId);

  if ((attemptCount ?? 0) > 0 && access.test.test_type === "online_mcq") {
    return {
      success: false,
      error:
        "Cannot change core test settings after students have already attempted this test.",
    };
  }

  const { error } = await access.supabase
    .from("tests")
    .update({
      title: v.title,
      description: v.description || null,
      instructions: v.instructions || null,
      class_id: v.classId,
      batch_id: v.batchId,
      subject: v.subject,
      chapter: v.chapter || null,
      duration_minutes: v.durationMinutes,
      total_marks:
        access.test.test_type === "offline_exam"
          ? v.totalMarks
          : access.test.total_marks,
      passing_marks: v.passingMarks,
      negative_marking_enabled: v.negativeMarkingEnabled,
      negative_marks: v.negativeMarkingEnabled ? v.negativeMarks : 0,
      max_attempts: v.maxAttempts,
      starts_at: v.startsAt ? new Date(v.startsAt).toISOString() : null,
      ends_at: v.endsAt ? new Date(v.endsAt).toISOString() : null,
      exam_date: v.examDate || null,
      result_publish_mode: v.resultPublishMode,
    })
    .eq("id", testId)
    .eq("institute_id", access.instituteId);

  if (error) return { success: false, error: error.message };

  revalidateTestPaths(testId);
  return { success: true };
}

export async function saveTestQuestionsAction(
  testId: string,
  questions: TestQuestionInput[]
): Promise<ActionResult<{ totalQuestions: number; totalMarks: number }>> {
  const access = await assertTestStaffAccess(testId);
  if (!access.ok) return { success: false, error: access.error };

  const listSchema = z.array(testQuestionSchema).max(500);
  const parsed = listSchema.safeParse(questions);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Invalid question payload",
    };
  }

  // Fetch existing image paths so we can clean up removed images after atomic save
  const { data: existingRows } = await access.supabase
    .from("test_questions")
    .select("image_path")
    .eq("test_id", testId)
    .eq("institute_id", access.instituteId);

  const oldPaths = new Set(
    (existingRows ?? [])
      .map((r) => r.image_path)
      .filter((p): p is string => Boolean(p))
  );

  const rpcPayload = parsed.data.map((q) => ({
    external_question_id: q.external_question_id ?? null,
    question_text: q.question_text,
    options: q.options,
    correct_answer: q.correct_answer,
    marks: q.marks,
    negative_marks: q.negative_marks ?? 0,
    explanation: q.explanation ?? null,
    image_path: q.image_path ?? null,
    image_metadata: q.image_metadata ?? null,
  }));

  const { data, error } = await access.supabase.rpc(
    "replace_test_questions_atomic",
    {
      p_test_id: testId,
      p_questions: rpcPayload,
    }
  );

  if (error || !data) {
    return {
      success: false,
      error: error?.message ?? "Failed to save questions.",
    };
  }

  const newPaths = new Set(
    parsed.data
      .map((q) => q.image_path)
      .filter((p): p is string => Boolean(p))
  );
  const orphanedPaths = Array.from(oldPaths).filter((p) => !newPaths.has(p));
  if (orphanedPaths.length > 0) {
    await access.supabase.storage
      .from(STORAGE_BUCKET)
      .remove(orphanedPaths)
      .catch(() => null);
  }

  const resObj = data as { total_questions: number; total_marks: number };
  revalidateTestPaths(testId);

  return {
    success: true,
    data: {
      totalQuestions: resObj.total_questions,
      totalMarks: resObj.total_marks,
    },
  };
}

export async function scheduleOrPublishTestAction(
  input: ScheduleTestInput
): Promise<ActionResult> {
  const parsed = scheduleTestSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Invalid schedule settings",
    };
  }

  const access = await assertTestStaffAccess(parsed.data.testId);
  if (!access.ok) return { success: false, error: access.error };

  const v = parsed.data;
  if (
    access.test.test_type === "online_mcq" &&
    (v.action === "publish" || v.action === "schedule") &&
    access.test.total_questions === 0
  ) {
    return {
      success: false,
      error: "Add at least one MCQ question before publishing or scheduling.",
    };
  }

  const statusMap = {
    draft: "draft",
    schedule: "scheduled",
    publish: "published",
    complete: "completed",
  } as const;

  const nextStatus = statusMap[v.action];
  const startsAtIso = v.startsAt ? new Date(v.startsAt).toISOString() : null;
  const endsAtIso = v.endsAt ? new Date(v.endsAt).toISOString() : null;

  if (v.action === "schedule" && !startsAtIso) {
    return {
      success: false,
      error: "Start date & time is required when scheduling a test.",
    };
  }

  const { error } = await access.supabase
    .from("tests")
    .update({
      status: nextStatus,
      starts_at: startsAtIso,
      ends_at: endsAtIso,
      result_publish_mode: v.resultPublishMode,
      published_at:
        v.action === "publish" ? new Date().toISOString() : undefined,
    })
    .eq("id", access.test.id)
    .eq("institute_id", access.instituteId);

  if (error) return { success: false, error: error.message };

  await access.supabase.from("audit_logs").insert({
    institute_id: access.instituteId,
    actor_id: access.userId,
    action: `test.${nextStatus}`,
    entity_type: "tests",
    entity_id: access.test.id,
    metadata: { starts_at: startsAtIso, ends_at: endsAtIso },
  });

  revalidateTestPaths(access.test.id);
  return { success: true };
}

export async function publishTestResultsAction(
  testId: string
): Promise<ActionResult> {
  const access = await assertTestStaffAccess(testId);
  if (!access.ok) return { success: false, error: access.error };

  const nowIso = new Date().toISOString();

  const { error: resError } = await access.supabase
    .from("test_results")
    .update({ published_at: nowIso })
    .eq("test_id", testId)
    .eq("institute_id", access.instituteId)
    .is("published_at", null);

  if (resError) return { success: false, error: resError.message };

  await access.supabase
    .from("tests")
    .update({ result_published_at: nowIso })
    .eq("id", testId)
    .eq("institute_id", access.instituteId);

  await access.supabase.from("audit_logs").insert({
    institute_id: access.instituteId,
    actor_id: access.userId,
    action: "test.results_published",
    entity_type: "tests",
    entity_id: testId,
    metadata: { published_at: nowIso },
  });

  // Best-effort in-app notifications for each student with a linked profile.
  try {
    const { data: resultRows } = await access.supabase
      .from("test_results")
      .select("student_id, obtained_marks, total_marks")
      .eq("test_id", testId)
      .eq("institute_id", access.instituteId)
      .not("published_at", "is", null);

    const studentIds = Array.from(
      new Set((resultRows ?? []).map((r) => r.student_id as string))
    );
    if (studentIds.length > 0) {
      const { data: studentRows } = await access.supabase
        .from("students")
        .select("id, profile_id")
        .in("id", studentIds)
        .eq("institute_id", access.instituteId)
        .not("profile_id", "is", null);

      const profileByStudent = new Map(
        (studentRows ?? [])
          .filter((s) => Boolean(s.profile_id))
          .map((s) => [s.id as string, s.profile_id as string])
      );

      const { buildTestResultNotification } = await import(
        "@/lib/notifications/student-notifications"
      );

      const notifRows = (resultRows ?? [])
        .map((r) => {
          const recipientProfileId = profileByStudent.get(r.student_id);
          if (!recipientProfileId) return null;
          const built = buildTestResultNotification({
            testId,
            testTitle: access.test.title,
            obtainedMarks: Number(r.obtained_marks),
            totalMarks: Number(r.total_marks),
          });
          return {
            institute_id: access.instituteId,
            recipient_profile_id: recipientProfileId,
            ...built,
          };
        })
        .filter((row): row is NonNullable<typeof row> => row !== null);

      if (notifRows.length > 0) {
        const { error: notifError } = await access.supabase
          .from("notifications")
          .upsert(notifRows, {
            onConflict: "recipient_profile_id,dedupe_key",
            ignoreDuplicates: true,
          });
        if (notifError) {
          console.error(
            "[tests:notifications] publish insert failed:",
            notifError.code,
            notifError.message
          );
        }

        const { dispatchWebPushNotifications } = await import(
          "@/lib/notifications/web-push"
        );
        await dispatchWebPushNotifications(
          access.supabase,
          notifRows.map((row) => ({
            recipientProfileId: row.recipient_profile_id,
            title: row.title,
            body: row.message,
            url: row.link_url,
          })),
          "tests.publish"
        );
      }
    }
  } catch (err) {
    console.error("[tests:notifications] publish unexpected error:", err);
  }

  revalidateTestPaths(testId);
  return { success: true };
}

export async function correctQuestionAnswerKeyAction(input: {
  testId: string;
  questionId: string;
  correctAnswer: OptionKey;
  explanation?: string;
  reason: string;
}): Promise<ActionResult<{ recalculated: number }>> {
  const schema = z.object({
    testId: z.string().uuid(),
    questionId: z.string().uuid(),
    correctAnswer: z.enum(["A", "B", "C", "D"]),
    explanation: z.string().trim().max(3000).optional(),
    reason: z.string().trim().min(3, "Correction reason is required").max(500),
  });

  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Invalid correction data",
    };
  }

  const access = await assertTestStaffAccess(parsed.data.testId);
  if (!access.ok) return { success: false, error: access.error };

  const { error: qErr } = await access.supabase
    .from("test_questions")
    .update({
      correct_answer: parsed.data.correctAnswer,
      explanation: parsed.data.explanation || null,
    })
    .eq("id", parsed.data.questionId)
    .eq("test_id", parsed.data.testId)
    .eq("institute_id", access.instituteId);

  if (qErr) return { success: false, error: qErr.message };

  const { data, error: recErr } = await access.supabase.rpc(
    "recalculate_test_results",
    {
      p_test_id: parsed.data.testId,
      p_reason: parsed.data.reason,
    }
  );

  if (recErr) return { success: false, error: recErr.message };

  revalidateTestPaths(parsed.data.testId);
  const res = (data ?? { recalculated: 0 }) as { recalculated: number };
  return { success: true, data: { recalculated: res.recalculated } };
}

export async function adjustStudentResultAction(input: {
  testId: string;
  resultId: string;
  obtainedMarks: number;
  remarks?: string;
  reason: string;
}): Promise<ActionResult> {
  const schema = z.object({
    testId: z.string().uuid(),
    resultId: z.string().uuid(),
    obtainedMarks: z.coerce.number().min(-1000).max(10000),
    remarks: z.string().trim().max(300).optional(),
    reason: z.string().trim().min(3, "Adjustment reason is required").max(500),
  });

  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Invalid adjustment",
    };
  }

  const access = await assertTestStaffAccess(parsed.data.testId);
  if (!access.ok) return { success: false, error: access.error };

  const { data: existing } = await access.supabase
    .from("test_results")
    .select("id, obtained_marks, total_marks, student_id")
    .eq("id", parsed.data.resultId)
    .eq("test_id", parsed.data.testId)
    .eq("institute_id", access.instituteId)
    .maybeSingle();

  if (!existing) return { success: false, error: "Result record not found." };

  const total = Number(existing.total_marks) || Number(access.test.total_marks);
  const pct =
    total > 0
      ? Number(
          ((Math.max(parsed.data.obtainedMarks, 0) / total) * 100).toFixed(2)
        )
      : 0;
  const status =
    parsed.data.obtainedMarks >= Number(access.test.passing_marks)
      ? "pass"
      : "fail";

  const { error } = await access.supabase
    .from("test_results")
    .update({
      obtained_marks: parsed.data.obtainedMarks,
      percentage: pct,
      result_status: status,
      remarks: parsed.data.remarks || null,
      adjustment_reason: parsed.data.reason,
      adjusted_by: access.userId,
    })
    .eq("id", existing.id)
    .eq("institute_id", access.instituteId);

  if (error) return { success: false, error: error.message };

  await access.supabase.from("audit_logs").insert({
    institute_id: access.instituteId,
    actor_id: access.userId,
    action: "test.result_adjusted",
    entity_type: "test_results",
    entity_id: existing.id,
    metadata: {
      test_id: parsed.data.testId,
      student_id: existing.student_id,
      old_marks: existing.obtained_marks,
      new_marks: parsed.data.obtainedMarks,
      reason: parsed.data.reason,
    },
  });

  revalidateTestPaths(parsed.data.testId);
  return { success: true };
}

export async function saveOfflineExamMarksAction(
  input: OfflineMarksEntryInput
): Promise<ActionResult<{ savedCount: number }>> {
  const parsed = offlineMarksEntrySchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Invalid marks entries",
    };
  }

  const access = await assertTestStaffAccess(parsed.data.testId);
  if (!access.ok) return { success: false, error: access.error };

  if (access.test.test_type !== "offline_exam") {
    return {
      success: false,
      error: "Manual marks entry is only for offline examinations.",
    };
  }

  const maxMarks = Number(access.test.total_marks);
  if (maxMarks <= 0) {
    return {
      success: false,
      error: "Set total maximum marks greater than 0 before saving marks.",
    };
  }

  for (const entry of parsed.data.entries) {
    if (entry.obtainedMarks > maxMarks) {
      return {
        success: false,
        error: `Obtained marks (${entry.obtainedMarks}) cannot exceed maximum marks (${maxMarks}).`,
      };
    }
  }

  const nowIso = new Date().toISOString();
  const rows = parsed.data.entries.map((entry) => {
    const pct = Number(((entry.obtainedMarks / maxMarks) * 100).toFixed(2));
    const status =
      entry.obtainedMarks >= Number(access.test.passing_marks) ? "pass" : "fail";
    return {
      institute_id: access.instituteId,
      test_id: access.test.id,
      attempt_id: null,
      student_id: entry.studentId,
      obtained_marks: entry.obtainedMarks,
      total_marks: maxMarks,
      percentage: pct,
      result_status: status,
      remarks: entry.remarks || null,
      published_at: parsed.data.publishNow ? nowIso : null,
    };
  });

  const { error } = await access.supabase
    .from("test_results")
    .upsert(rows, { onConflict: "test_id,student_id" });

  if (error) return { success: false, error: error.message };

  await access.supabase
    .from("tests")
    .update({
      status: "completed",
      published_at: nowIso,
      result_published_at: parsed.data.publishNow ? nowIso : undefined,
    })
    .eq("id", access.test.id)
    .eq("institute_id", access.instituteId);

  await access.supabase.from("audit_logs").insert({
    institute_id: access.instituteId,
    actor_id: access.userId,
    action: "test.offline_marks_saved",
    entity_type: "tests",
    entity_id: access.test.id,
    metadata: { count: rows.length, published: parsed.data.publishNow },
  });

  if (parsed.data.publishNow && rows.length > 0) {
    try {
      const studentIds = Array.from(new Set(rows.map((r) => r.student_id)));
      const { data: studentRows } = await access.supabase
        .from("students")
        .select("id, profile_id")
        .in("id", studentIds)
        .eq("institute_id", access.instituteId)
        .not("profile_id", "is", null);

      const profileByStudent = new Map(
        (studentRows ?? [])
          .filter((s) => Boolean(s.profile_id))
          .map((s) => [s.id as string, s.profile_id as string])
      );

      const { buildTestResultNotification } = await import(
        "@/lib/notifications/student-notifications"
      );

      const notifRows = rows
        .map((r) => {
          const recipientProfileId = profileByStudent.get(r.student_id);
          if (!recipientProfileId) return null;
          const built = buildTestResultNotification({
            testId: access.test.id,
            testTitle: access.test.title,
            obtainedMarks: Number(r.obtained_marks),
            totalMarks: Number(r.total_marks),
          });
          return {
            institute_id: access.instituteId,
            recipient_profile_id: recipientProfileId,
            ...built,
          };
        })
        .filter((row): row is NonNullable<typeof row> => row !== null);

      if (notifRows.length > 0) {
        const { error: notifError } = await access.supabase
          .from("notifications")
          .upsert(notifRows, {
            onConflict: "recipient_profile_id,dedupe_key",
            ignoreDuplicates: true,
          });
        if (notifError) {
          console.error(
            "[tests:notifications] offline publish insert failed:",
            notifError.code,
            notifError.message
          );
        }

        const { dispatchWebPushNotifications } = await import(
          "@/lib/notifications/web-push"
        );
        await dispatchWebPushNotifications(
          access.supabase,
          notifRows.map((row) => ({
            recipientProfileId: row.recipient_profile_id,
            title: row.title,
            body: row.message,
            url: row.link_url,
          })),
          "tests.offline_publish"
        );
      }
    } catch (err) {
      console.error("[tests:notifications] offline publish error:", err);
    }
  }

  revalidateTestPaths(access.test.id);
  return { success: true, data: { savedCount: rows.length } };
}

export async function deleteDraftTestAction(
  testId: string
): Promise<ActionResult> {
  const access = await assertTestStaffAccess(testId);
  if (!access.ok) return { success: false, error: access.error };

  const { count: attemptCount } = await access.supabase
    .from("test_attempts")
    .select("id", { count: "exact", head: true })
    .eq("test_id", testId);

  if ((attemptCount ?? 0) > 0) {
    return {
      success: false,
      error: "Cannot delete a test that already has student attempts.",
    };
  }

  const { error } = await access.supabase
    .from("tests")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", testId)
    .eq("institute_id", access.instituteId);

  if (error) return { success: false, error: error.message };

  revalidateTestPaths(testId);
  return { success: true };
}

// ---------------------------------------------------------------------------
// Student Online Exam Server Actions (Server-Enforced Timer & Auto-Grading)
// ---------------------------------------------------------------------------

export async function startStudentTestAttemptAction(testId: string): Promise<
  ActionResult<{
    attemptId: string;
    startedAt: string;
    expiresAt: string;
    resumed: boolean;
  }>
> {
  if (!z.string().uuid().safeParse(testId).success) {
    return { success: false, error: "Invalid test ID." };
  }

  const ctx = await getAuthContext();
  if (!ctx || !ctx.institute || ctx.profile.role !== "student") {
    return { success: false, error: "Student authentication required." };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("start_test_attempt", {
    p_test_id: testId,
  });

  if (error || !data) {
    return {
      success: false,
      error: error?.message ?? "Unable to start test attempt.",
    };
  }

  const res = data as {
    attempt_id: string;
    started_at: string;
    expires_at: string;
    resumed: boolean;
  };

  return {
    success: true,
    data: {
      attemptId: res.attempt_id,
      startedAt: res.started_at,
      expiresAt: res.expires_at,
      resumed: res.resumed,
    },
  };
}

export async function saveStudentAnswerAction(input: {
  attemptId: string;
  questionId: string;
  selectedAnswer: OptionKey | null;
  markedForReview: boolean;
}): Promise<ActionResult<{ saved: boolean; expired: boolean }>> {
  const schema = z.object({
    attemptId: z.string().uuid(),
    questionId: z.string().uuid(),
    selectedAnswer: z.enum(["A", "B", "C", "D"]).nullable(),
    markedForReview: z.boolean().default(false),
  });

  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: "Invalid answer payload." };
  }

  const ctx = await getAuthContext();
  if (!ctx || !ctx.institute || ctx.profile.role !== "student") {
    return { success: false, error: "Student authentication required." };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("save_student_test_answer", {
    p_attempt_id: parsed.data.attemptId,
    p_question_id: parsed.data.questionId,
    p_selected_answer: parsed.data.selectedAnswer,
    p_marked_for_review: parsed.data.markedForReview,
  });

  if (error || !data) {
    return {
      success: false,
      error: error?.message ?? "Failed to save answer.",
    };
  }

  const res = data as { saved: boolean; expired: boolean };
  return { success: true, data: res };
}

export async function submitStudentTestAttemptAction(
  attemptId: string,
  isAuto = false
): Promise<
  ActionResult<{ attemptId: string; status: string; alreadySubmitted: boolean }>
> {
  if (!z.string().uuid().safeParse(attemptId).success) {
    return { success: false, error: "Invalid attempt ID." };
  }

  const ctx = await getAuthContext();
  if (!ctx || !ctx.institute || ctx.profile.role !== "student") {
    return { success: false, error: "Student authentication required." };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("submit_student_test_attempt", {
    p_attempt_id: attemptId,
    p_is_auto: isAuto,
  });

  if (error || !data) {
    return {
      success: false,
      error: error?.message ?? "Failed to submit test attempt.",
    };
  }

  const res = data as {
    attempt_id: string;
    status: string;
    already_submitted: boolean;
  };

  revalidatePath("/student/tests");
  revalidatePath("/student/dashboard");
  revalidatePath("/teacher/tests");
  revalidatePath("/admin/tests");

  return {
    success: true,
    data: {
      attemptId: res.attempt_id,
      status: res.status,
      alreadySubmitted: res.already_submitted,
    },
  };
}
