import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Pencil } from "lucide-react";
import { requireAdminWithInstitute } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/page-header";
import { Badge } from "@/components/ui/badge";
import { ArchiveStudentButton } from "@/components/students/archive-student-button";
import { StudentEnrollmentCodeCard } from "@/components/students/student-enrollment-code-card";
import {
  StudentProfileTabs,
  type EnrolledBatchItem,
} from "@/components/students/student-profile-tabs";
import {
  buildStudentAttendanceTabData,
  buildStudentFeesTabData,
  buildStudentTestsTabData,
  type RawAttendanceRow,
  type RawFeeAccountRow,
  type RawFeeInstallmentRow,
  type RawFeePaymentRow,
  type RawTestResultRow,
} from "@/lib/students/profile-tabs-data";
import type { Student } from "@/types/database";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Student Profile",
};

interface StudentDetailPageProps {
  params: Promise<{ id: string }>;
}

const STATUS_BADGE: Record<
  Student["status"],
  { label: string; variant: "success" | "warning" | "default" }
> = {
  active: { label: "Active", variant: "success" },
  inactive: { label: "Inactive", variant: "warning" },
  archived: { label: "Archived", variant: "default" },
};

export default async function StudentDetailPage({
  params,
}: StudentDetailPageProps) {
  const ctx = await requireAdminWithInstitute();
  const supabase = await createClient();
  const { id } = await params;

  const { data: studentData, error } = await supabase
    .from("students")
    .select("*")
    .eq("id", id)
    .eq("institute_id", ctx.institute.id)
    .is("deleted_at", null)
    .single();

  if (error || !studentData) {
    notFound();
  }

  const student = studentData as Student;

  const [
    { data: enrollmentRows },
    { data: activeCodeRow },
    attendanceRes,
    testsRes,
    feeAccountsRes,
    feePaymentsRes,
  ] = await Promise.all([
    supabase
      .from("batch_students")
      .select(
        `
        enrolled_at,
        batches!inner (
          id,
          name,
          class_grade,
          days_of_week,
          start_time,
          end_time,
          room,
          deleted_at,
          subjects ( name )
        )
      `
      )
      .eq("student_id", student.id)
      .eq("institute_id", ctx.institute.id)
      .eq("status", "active"),
    supabase
      .from("enrollment_codes")
      .select("id, code, expires_at")
      .eq("student_id", student.id)
      .eq("institute_id", ctx.institute.id)
      .is("used_at", null)
      .is("revoked_at", null)
      .gt("expires_at", new Date().toISOString())
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase
      .from("attendance_records")
      .select(
        `
        id,
        student_id,
        institute_id,
        status,
        attendance_sessions!inner (
          id,
          batch_id,
          attendance_date,
          batches!inner (
            id,
            name,
            subjects ( name )
          )
        )
      `
      )
      .eq("student_id", student.id)
      .eq("institute_id", ctx.institute.id)
      .order("created_at", { ascending: false })
      .limit(100),
    supabase
      .from("test_results")
      .select(
        `
        id,
        test_id,
        student_id,
        institute_id,
        obtained_marks,
        total_marks,
        percentage,
        result_status,
        published_at,
        tests!inner (
          id,
          title,
          subject,
          test_type,
          total_marks,
          exam_date,
          starts_at,
          status,
          deleted_at
        )
      `
      )
      .eq("student_id", student.id)
      .eq("institute_id", ctx.institute.id)
      .not("published_at", "is", null)
      .is("tests.deleted_at", null)
      .order("published_at", { ascending: false })
      .limit(50),
    supabase
      .from("student_fee_accounts")
      .select(
        `
        id,
        student_id,
        institute_id,
        total_amount,
        discount_amount,
        final_amount,
        status,
        fee_structures ( name, payment_frequency, subject )
      `
      )
      .eq("student_id", student.id)
      .eq("institute_id", ctx.institute.id)
      .order("created_at", { ascending: false })
      .limit(50),
    supabase
      .from("payments")
      .select(
        `
        id,
        student_id,
        institute_id,
        fee_account_id,
        amount,
        payment_method,
        payment_date,
        transaction_reference,
        status,
        payment_receipts ( id, receipt_number, receipt_status )
      `
      )
      .eq("student_id", student.id)
      .eq("institute_id", ctx.institute.id)
      .order("payment_date", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(100),
  ]);

  const feeAccountIds = (feeAccountsRes.data ?? []).map((a) => a.id as string);
  const feeInstallmentsRes =
    feeAccountIds.length > 0 && !feeAccountsRes.error
      ? await supabase
          .from("fee_installments")
          .select(
            "id, institute_id, fee_account_id, installment_number, amount_due, amount_paid, due_date, status"
          )
          .in("fee_account_id", feeAccountIds)
          .eq("institute_id", ctx.institute.id)
          .order("due_date", { ascending: true })
          .limit(200)
      : { data: [], error: null };

  const attendanceData = buildStudentAttendanceTabData({
    rows: (attendanceRes.data ?? []) as unknown as RawAttendanceRow[],
    studentId: student.id,
    instituteId: ctx.institute.id,
    error: attendanceRes.error ? attendanceRes.error.message : null,
  });

  const testsData = buildStudentTestsTabData({
    rows: (testsRes.data ?? []) as unknown as RawTestResultRow[],
    studentId: student.id,
    instituteId: ctx.institute.id,
    error: testsRes.error ? testsRes.error.message : null,
  });

  const feeLoadError =
    feeAccountsRes.error?.message ??
    feeInstallmentsRes.error?.message ??
    feePaymentsRes.error?.message ??
    null;

  const feesData = buildStudentFeesTabData({
    accounts: (feeAccountsRes.data ?? []) as unknown as RawFeeAccountRow[],
    installments: (feeInstallmentsRes.data ??
      []) as unknown as RawFeeInstallmentRow[],
    payments: (feePaymentsRes.data ?? []) as unknown as RawFeePaymentRow[],
    studentId: student.id,
    instituteId: ctx.institute.id,
    error: feeLoadError,
  });

  const enrolledBatches: EnrolledBatchItem[] = (enrollmentRows ?? [])
    .map((row) => {
      const b = Array.isArray(row.batches) ? row.batches[0] : row.batches;
      if (!b || b.deleted_at) return null;
      const subj = Array.isArray(b.subjects) ? b.subjects[0] : b.subjects;
      return {
        id: b.id as string,
        name: b.name as string,
        class_grade: b.class_grade as string,
        subject_name: (subj?.name as string) ?? "Subject",
        days_of_week: (b.days_of_week as string[]) ?? [],
        start_time: b.start_time as string,
        end_time: b.end_time as string,
        room: (b.room as string | null) ?? null,
        enrolled_at: row.enrolled_at as string,
      };
    })
    .filter((item): item is EnrolledBatchItem => item !== null);

  const badge = STATUS_BADGE[student.status];

  return (
    <div className="space-y-6">
      <PageHeader
        title={student.full_name}
        description={`${student.student_code} • ${student.class_grade}`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={badge.variant}>{badge.label}</Badge>
            <Link
              href="/students"
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md text-xs font-medium bg-surface border border-border-strong text-foreground hover:bg-surface-muted transition-colors"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>All Students</span>
            </Link>
            <Link
              href={`/students/${student.id}/edit`}
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md text-xs font-medium bg-forest text-white hover:bg-forest-hover transition-colors"
            >
              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Edit</span>
            </Link>
            {student.status !== "archived" && (
              <ArchiveStudentButton
                studentId={student.id}
                studentName={student.full_name}
              />
            )}
          </div>
        }
      />

      <StudentEnrollmentCodeCard
        studentId={student.id}
        isLinked={Boolean(student.profile_id)}
        isArchived={student.status === "archived"}
        activeCode={
          activeCodeRow
            ? {
                id: activeCodeRow.id,
                code: activeCodeRow.code,
                expires_at: activeCodeRow.expires_at,
              }
            : null
        }
      />

      <StudentProfileTabs
        student={student}
        enrolledBatches={enrolledBatches}
        attendanceData={attendanceData}
        testsData={testsData}
        feesData={feesData}
      />
    </div>
  );
}
