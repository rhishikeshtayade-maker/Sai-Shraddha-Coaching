import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { requireTeacherPortal } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import {
  TestWizard,
  type ExistingTestForWizard,
  type WizardBatchOption,
  type WizardClassOption,
} from "@/components/tests/test-wizard";
import {
  TestResultsManager,
  type OfflineStudentRosterItem,
  type TestAnswerKeyQuestionItem,
  type TestResultRowItem,
} from "@/components/tests/test-results-manager";
import type {
  McqOption,
  OptionKey,
  ResultPublishMode,
  TestQuestionInput,
  TestStatus,
  TestType,
} from "@/lib/validations/tests";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Manage Test — Teacher Portal",
};

interface TeacherTestDetailPageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string }>;
}

export default async function TeacherTestDetailPage({
  params,
  searchParams,
}: TeacherTestDetailPageProps) {
  const ctx = await requireTeacherPortal();
  const supabase = await createClient();
  const { id } = await params;
  const query = await searchParams;
  const activeTab = query.tab === "edit" ? "edit" : "manage";

  const { data: test } = await supabase
    .from("tests")
    .select("*")
    .eq("id", id)
    .eq("institute_id", ctx.institute.id)
    .is("deleted_at", null)
    .maybeSingle();

  if (!test) notFound();

  const [
    { data: classRows },
    { data: batchRows },
    { data: qRows },
    { data: resultRows },
    { count: attemptCount },
    { data: rosterRows },
  ] = await Promise.all([
    supabase
      .from("classes")
      .select("id, name, board, section")
      .eq("institute_id", ctx.institute.id)
      .is("deleted_at", null)
      .order("name", { ascending: true }),
    supabase
      .from("batches")
      .select("id, name, class_id, subjects ( name )")
      .eq("institute_id", ctx.institute.id)
      .is("deleted_at", null)
      .order("name", { ascending: true }),
    supabase
      .from("test_questions")
      .select("*")
      .eq("test_id", test.id)
      .eq("institute_id", ctx.institute.id)
      .order("position", { ascending: true }),
    supabase
      .from("test_results")
      .select(
        `
        id,
        student_id,
        obtained_marks,
        total_marks,
        percentage,
        result_status,
        remarks,
        adjustment_reason,
        published_at,
        students!inner ( student_code, full_name )
      `
      )
      .eq("test_id", test.id)
      .eq("institute_id", ctx.institute.id),
    supabase
      .from("test_attempts")
      .select("id", { count: "exact", head: true })
      .eq("test_id", test.id),
    test.test_type === "offline_exam"
      ? supabase
          .from("batch_students")
          .select(
            "students!inner ( id, student_code, full_name, status, deleted_at )"
          )
          .eq("batch_id", test.batch_id)
          .eq("institute_id", ctx.institute.id)
          .eq("status", "active")
      : Promise.resolve({ data: [] }),
  ]);

  const classes: WizardClassOption[] = (classRows ?? []).map((c) => ({
    id: c.id,
    name: c.name,
    board: c.board,
    section: c.section,
  }));

  const batches: WizardBatchOption[] = (batchRows ?? []).map((b) => {
    const subj = Array.isArray(b.subjects) ? b.subjects[0] : b.subjects;
    return {
      id: b.id,
      name: b.name,
      class_id: b.class_id,
      subject_name: (subj?.name as string | undefined) ?? null,
    };
  });

  const existingTest: ExistingTestForWizard = {
    id: test.id,
    title: test.title,
    class_id: test.class_id,
    batch_id: test.batch_id,
    subject: test.subject,
    chapter: test.chapter,
    description: test.description,
    instructions: test.instructions,
    test_type: test.test_type as TestType,
    duration_minutes: test.duration_minutes,
    total_marks: Number(test.total_marks),
    passing_marks: Number(test.passing_marks),
    negative_marking_enabled: Boolean(test.negative_marking_enabled),
    negative_marks: Number(test.negative_marks),
    max_attempts: test.max_attempts,
    starts_at: test.starts_at,
    ends_at: test.ends_at,
    exam_date: test.exam_date,
    result_publish_mode: test.result_publish_mode as ResultPublishMode,
    status: test.status as TestStatus,
  };

  const initialQuestions: TestQuestionInput[] = (qRows ?? []).map((q) => ({
    id: q.id,
    external_question_id: q.external_question_id,
    question_text: q.question_text,
    options: (q.options as McqOption[]) ?? [],
    correct_answer: q.correct_answer as OptionKey,
    marks: Number(q.marks),
    negative_marks: Number(q.negative_marks),
    explanation: q.explanation,
    image_path: q.image_path,
    image_metadata: q.image_metadata,
  }));

  const results: TestResultRowItem[] = (resultRows ?? [])
    .map((r) => {
      const s = Array.isArray(r.students) ? r.students[0] : r.students;
      return {
        id: r.id,
        student_id: r.student_id,
        student_code: String(s?.student_code ?? ""),
        student_name: String(s?.full_name ?? "Student"),
        obtained_marks: Number(r.obtained_marks),
        total_marks: Number(r.total_marks),
        percentage: Number(r.percentage),
        result_status: r.result_status as "pass" | "fail",
        remarks: r.remarks,
        adjustment_reason: r.adjustment_reason,
        published_at: r.published_at,
      };
    })
    .sort((a, b) => a.student_name.localeCompare(b.student_name));

  const answerKeyQuestions: TestAnswerKeyQuestionItem[] = (qRows ?? []).map(
    (q) => ({
      id: q.id,
      position: q.position,
      question_text: q.question_text,
      correct_answer: q.correct_answer as OptionKey,
      marks: Number(q.marks),
      explanation: q.explanation,
      image_path: q.image_path,
    })
  );

  const resultByStudent = new Map(results.map((r) => [r.student_id, r]));
  const offlineRoster: OfflineStudentRosterItem[] = (rosterRows ?? [])
    .map((r) => {
      const s = Array.isArray(r.students) ? r.students[0] : r.students;
      if (!s || s.deleted_at || s.status === "archived") return null;
      const existing = resultByStudent.get(s.id as string);
      return {
        student_id: s.id as string,
        student_code: String(s.student_code),
        full_name: String(s.full_name),
        existing_marks: existing ? existing.obtained_marks : null,
        existing_remarks: existing?.remarks ?? "",
      };
    })
    .filter((x): x is OfflineStudentRosterItem => x !== null)
    .sort((a, b) => a.full_name.localeCompare(b.full_name));

  return (
    <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-bold text-foreground truncate">
              {test.title}
            </h1>
            <p className="text-sm text-foreground-muted mt-0.5">
              {test.subject}
              {test.chapter ? ` • ${test.chapter}` : ""}
            </p>
          </div>
          <Link
            href="/teacher/tests"
            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md text-xs font-medium text-foreground-secondary hover:bg-surface-muted border border-border bg-surface self-start sm:self-auto shrink-0"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>All Tests</span>
          </Link>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={`/teacher/tests/${test.id}`}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold border ${
              activeTab === "manage"
                ? "bg-forest text-white border-forest"
                : "bg-surface text-foreground-secondary border-border"
            }`}
          >
            Submissions, Results &amp; Answer Key
          </Link>
          <Link
            href={`/teacher/tests/${test.id}?tab=edit`}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold border ${
              activeTab === "edit"
                ? "bg-forest text-white border-forest"
                : "bg-surface text-foreground-secondary border-border"
            }`}
          >
            Edit Test &amp; Questions
          </Link>
        </div>

        {activeTab === "edit" ? (
          <TestWizard
            classes={classes}
            batches={batches}
            existingTest={existingTest}
            initialQuestions={initialQuestions}
            hasAttempts={(attemptCount ?? 0) > 0}
            basePath="/teacher/tests"
          />
        ) : (
          <TestResultsManager
            testId={test.id}
            testType={test.test_type as TestType}
            status={test.status as TestStatus}
            totalMarks={Number(test.total_marks)}
            passingMarks={Number(test.passing_marks)}
            resultPublishedAt={test.result_published_at}
            results={results}
            questions={answerKeyQuestions}
            offlineRoster={offlineRoster}
            basePath="/teacher/tests"
          />
        )}
    </div>
  );
}
