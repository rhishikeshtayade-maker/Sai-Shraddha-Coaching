import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { getStudentPortalData } from "@/lib/student/portal-data";
import { getServerNowMs } from "@/lib/tests/grading";
import { createClient } from "@/lib/supabase/server";
import { formatDateTimeIST } from "@/lib/date-format";
import { PageHeader } from "@/components/ui/page-header";
import {
  StudentExamRunner,
  type StudentExamQuestionItem,
  type StudentSavedAnswerItem,
} from "@/components/tests/student-exam-runner";
import type { McqOption, OptionKey } from "@/lib/validations/tests";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Take Test",
};

interface StudentTestDetailPageProps {
  params: Promise<{ id: string }>;
}

export default async function StudentTestDetailPage({
  params,
}: StudentTestDetailPageProps) {
  const data = await getStudentPortalData();
  const supabase = await createClient();
  const { id } = await params;

  if (!data.student) notFound();

  const { data: test } = await supabase
    .from("tests")
    .select("*")
    .eq("id", id)
    .eq("institute_id", data.institute.id)
    .is("deleted_at", null)
    .maybeSingle();

  if (!test) notFound();

  const [{ data: attemptRows }, { data: pubResult }] = await Promise.all([
    supabase
      .from("test_attempts")
      .select("id, status, expires_at, attempt_number")
      .eq("test_id", test.id)
      .eq("student_id", data.student.id)
      .order("attempt_number", { ascending: false }),
    supabase
      .from("test_results")
      .select("obtained_marks, total_marks, percentage, result_status, published_at")
      .eq("test_id", test.id)
      .eq("student_id", data.student.id)
      .not("published_at", "is", null)
      .maybeSingle(),
  ]);

  const attempts = attemptRows ?? [];
  const inProgress = attempts.find((a) => a.status === "in_progress") ?? null;
  const hasSubmittedAttempt = attempts.some(
    (a) => a.status === "submitted" || a.status === "auto_submitted"
  );

  let questions: StudentExamQuestionItem[] = [];
  let savedAnswers: StudentSavedAnswerItem[] = [];

  if (inProgress) {
    const [{ data: qData }, { data: ansData }] = await Promise.all([
      supabase.rpc("get_student_test_questions", { p_test_id: test.id }),
      supabase
        .from("test_answers")
        .select("question_id, selected_answer, marked_for_review")
        .eq("attempt_id", inProgress.id),
    ]);

    questions = (
      (qData ?? []) as {
        id: string;
        question_text: string;
        options: McqOption[];
        marks: number;
        negative_marks: number;
        image_path: string | null;
        position: number;
      }[]
    ).map((q) => ({
      id: q.id,
      position: q.position,
      question_text: q.question_text,
      options: q.options ?? [],
      marks: Number(q.marks),
      negative_marks: Number(q.negative_marks),
      image_path: q.image_path,
    }));

    savedAnswers = (ansData ?? []).map((a) => ({
      question_id: a.question_id,
      selected_answer: (a.selected_answer as OptionKey | null) ?? null,
      marked_for_review: Boolean(a.marked_for_review),
    }));
  }

  const now = getServerNowMs();
  let availabilityMessage: string | null = null;
  let canStart = false;

  if (test.test_type !== "online_mcq") {
    availabilityMessage = "This is an offline examination.";
  } else if (test.status !== "published") {
    availabilityMessage = "This test is not currently open for attempts.";
  } else if (test.starts_at && new Date(test.starts_at).getTime() > now) {
    availabilityMessage = `Starts on ${formatDateTimeIST(test.starts_at)}.`;
  } else if (test.ends_at && new Date(test.ends_at).getTime() <= now) {
    availabilityMessage = "The test submission window has closed.";
  } else if (!inProgress && attempts.length >= test.max_attempts) {
    availabilityMessage = null;
  } else {
    canStart = !inProgress;
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={test.title}
        description={`${test.subject}${test.chapter ? ` • ${test.chapter}` : ""}`}
        actions={
          <Link
            href="/student/tests"
            className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg text-sm font-medium bg-surface border border-border-strong text-foreground hover:bg-surface-muted transition-colors"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>All Tests</span>
          </Link>
        }
      />

      <StudentExamRunner
        testId={test.id}
        title={test.title}
        subject={test.subject}
        studentLabel={
          data.student.student_code
            ? `${data.student.full_name} • ${data.student.student_code}`
            : data.student.full_name
        }
        instructions={test.instructions}
        durationMinutes={test.duration_minutes}
        totalQuestions={test.total_questions}
        totalMarks={Number(test.total_marks)}
        negativeMarkingEnabled={Boolean(test.negative_marking_enabled)}
        negativeMarks={Number(test.negative_marks)}
        maxAttempts={test.max_attempts}
        attemptsUsed={attempts.length}
        canStart={canStart}
        availabilityMessage={availabilityMessage}
        activeAttempt={
          inProgress
            ? { id: inProgress.id, expires_at: inProgress.expires_at }
            : null
        }
        questions={questions}
        savedAnswers={savedAnswers}
        publishedResult={
          pubResult
            ? {
                obtained_marks: Number(pubResult.obtained_marks),
                total_marks: Number(pubResult.total_marks),
                percentage: Number(pubResult.percentage),
                result_status: pubResult.result_status as "pass" | "fail",
              }
            : null
        }
        hasSubmittedAttempt={hasSubmittedAttempt}
      />
    </div>
  );
}
