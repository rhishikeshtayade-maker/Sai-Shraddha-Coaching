import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, CalendarDays, Clock, MapPin, Pencil } from "lucide-react";
import { requireAdminWithInstitute } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { DAY_LABELS, formatTime12h } from "@/lib/validations/batch";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  BatchEnrollmentManager,
  type BatchEnrolledStudent,
  type EligibleStudentOption,
} from "@/components/batches/batch-enrollment-manager";
import {
  BatchTeacherManager,
  type AssignedTeacherItem,
  type BatchInviteCodeItem,
} from "@/components/batches/batch-teacher-manager";
import {
  BatchStudentCodeCard,
  type StudentBatchCodeItem,
} from "@/components/batches/batch-student-code-card";
import type { BatchWithSubject } from "@/types/database";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Batch Details",
};

interface BatchDetailPageProps {
  params: Promise<{ id: string }>;
}

export default async function BatchDetailPage({
  params,
}: BatchDetailPageProps) {
  const ctx = await requireAdminWithInstitute();
  const supabase = await createClient();
  const { id } = await params;

  const { data: batchData, error } = await supabase
    .from("batches")
    .select("*, subjects ( id, name )")
    .eq("id", id)
    .eq("institute_id", ctx.institute.id)
    .is("deleted_at", null)
    .single();

  if (error || !batchData) {
    notFound();
  }

  const batch = batchData as BatchWithSubject;

  const [
    { data: enrollmentRows },
    { data: allStudents },
    { data: teacherRows },
    { data: batchCodeRows },
    { data: studentCodeRows },
  ] = await Promise.all([
    supabase
      .from("batch_students")
      .select(
        `
        enrolled_at,
        students!inner (
          id,
          student_code,
          full_name,
          class_grade,
          parent_phone,
          status,
          deleted_at
        )
      `
      )
      .eq("batch_id", batch.id)
      .eq("institute_id", ctx.institute.id)
      .eq("status", "active")
      .order("enrolled_at", { ascending: false }),
    supabase
      .from("students")
      .select("id, student_code, full_name, class_grade, status")
      .eq("institute_id", ctx.institute.id)
      .neq("status", "archived")
      .is("deleted_at", null)
      .order("full_name", { ascending: true }),
    supabase
      .from("batch_teachers")
      .select(
        `
        teacher_id,
        assigned_at,
        profiles!inner (
          full_name,
          email
        )
      `
      )
      .eq("batch_id", batch.id)
      .eq("institute_id", ctx.institute.id)
      .eq("status", "active")
      .order("assigned_at", { ascending: false }),
    supabase
      .from("enrollment_codes")
      .select("id, code, expires_at")
      .eq("batch_id", batch.id)
      .eq("institute_id", ctx.institute.id)
      .eq("target_role", "tutor")
      .is("used_at", null)
      .is("revoked_at", null)
      .gt("expires_at", new Date().toISOString())
      .order("created_at", { ascending: false }),
    supabase
      .from("enrollment_codes")
      .select("id, code, expires_at, uses_count, max_uses")
      .eq("batch_id", batch.id)
      .eq("institute_id", ctx.institute.id)
      .eq("target_role", "student")
      .is("used_at", null)
      .is("revoked_at", null)
      .gt("expires_at", new Date().toISOString())
      .order("created_at", { ascending: false }),
  ]);

  const assignedTeachers: AssignedTeacherItem[] = (teacherRows ?? []).map((r) => {
    const p = Array.isArray(r.profiles) ? r.profiles[0] : r.profiles;
    return {
      teacher_id: r.teacher_id as string,
      full_name: (p?.full_name as string) ?? "",
      email: (p?.email as string) ?? "",
      assigned_at: r.assigned_at as string,
    };
  });

  const activeCodes: BatchInviteCodeItem[] = (batchCodeRows ?? []).map((c) => ({
    id: c.id,
    code: c.code,
    expires_at: c.expires_at,
  }));

  const activeStudentCodes: StudentBatchCodeItem[] = (
    studentCodeRows ?? []
  ).map((c) => ({
    id: c.id,
    code: c.code,
    expires_at: c.expires_at,
    uses_count: typeof c.uses_count === "number" ? c.uses_count : 0,
    max_uses: typeof c.max_uses === "number" ? c.max_uses : 1,
  }));

  const enrolledStudents: BatchEnrolledStudent[] = (enrollmentRows ?? [])
    .map((row) => {
      const s = Array.isArray(row.students) ? row.students[0] : row.students;
      if (!s || s.deleted_at || s.status === "archived") return null;
      return {
        id: s.id as string,
        student_code: s.student_code as string,
        full_name: s.full_name as string,
        class_grade: s.class_grade as string,
        parent_phone: s.parent_phone as string,
        enrolled_at: row.enrolled_at as string,
      };
    })
    .filter((s): s is BatchEnrolledStudent => s !== null);

  const enrolledSet = new Set(enrolledStudents.map((s) => s.id));
  const eligibleStudents: EligibleStudentOption[] = (allStudents ?? [])
    .filter((s) => !enrolledSet.has(s.id))
    .map((s) => ({
      id: s.id,
      student_code: s.student_code,
      full_name: s.full_name,
      class_grade: s.class_grade,
    }));

  return (
    <div className="space-y-6">
      <PageHeader
        title={batch.name}
        description={`${batch.subjects?.name ?? "Subject"} • ${batch.class_grade}`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={batch.status === "active" ? "success" : "warning"}>
              {batch.status === "active" ? "Active" : "Inactive"}
            </Badge>
            <Link
              href="/batches"
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md text-xs font-medium bg-surface border border-border-strong text-foreground hover:bg-surface-muted transition-colors"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>All Batches</span>
            </Link>
            <Link
              href={`/batches/${batch.id}/edit`}
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md text-xs font-medium bg-forest text-white hover:bg-forest-hover transition-colors"
            >
              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Edit Batch</span>
            </Link>
          </div>
        }
      />

      {/* Batch Timetable Summary */}
      <Card>
        <CardHeader>
          <CardTitle>Batch Timetable &amp; Details</CardTitle>
        </CardHeader>
        <CardContent className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm">
          <div className="flex items-start gap-2.5">
            <CalendarDays className="h-4 w-4 text-forest mt-0.5 shrink-0" />
            <div>
              <p className="text-xs text-foreground-muted">Class Days</p>
              <p className="font-medium text-foreground mt-0.5">
                {batch.days_of_week.map((d) => DAY_LABELS[d] ?? d).join(", ")}
              </p>
            </div>
          </div>

          <div className="flex items-start gap-2.5">
            <Clock className="h-4 w-4 text-forest mt-0.5 shrink-0" />
            <div>
              <p className="text-xs text-foreground-muted">Timing</p>
              <p className="font-medium text-foreground mt-0.5">
                {formatTime12h(batch.start_time)} – {formatTime12h(batch.end_time)}
              </p>
            </div>
          </div>

          <div className="flex items-start gap-2.5">
            <MapPin className="h-4 w-4 text-forest mt-0.5 shrink-0" />
            <div>
              <p className="text-xs text-foreground-muted">Room &amp; Capacity</p>
              <p className="font-medium text-foreground mt-0.5">
                {batch.room || "No room assigned"} •{" "}
                {batch.capacity !== null
                  ? `Max ${batch.capacity} students`
                  : "Unlimited capacity"}
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      <BatchStudentCodeCard
        batchId={batch.id}
        batchName={batch.name}
        batchStatus={batch.status}
        activeCodes={activeStudentCodes}
      />

      <BatchTeacherManager
        batchId={batch.id}
        batchName={batch.name}
        assignedTeachers={assignedTeachers}
        activeCodes={activeCodes}
      />

      <BatchEnrollmentManager
        batchId={batch.id}
        batchStatus={batch.status}
        capacity={batch.capacity}
        enrolledStudents={enrolledStudents}
        eligibleStudents={eligibleStudents}
      />
    </div>
  );
}
