import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, BookOpenCheck, LogOut } from "lucide-react";
import { requireTeacherPortal } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { signOutAction } from "@/lib/auth/actions";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  AttendanceMarker,
  type AttendanceRosterStudent,
  type ExistingSessionSummary,
} from "@/components/attendance/attendance-marker";
import type { BatchWithSubject } from "@/types/database";

export const instant = false;

export const metadata: Metadata = {
  title: "Mark Attendance — Teacher Portal",
};

interface TeacherBatchAttendancePageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ date?: string }>;
}

function getTodayInTimezone(timezone: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone || "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

export default async function TeacherBatchAttendancePage({
  params,
  searchParams,
}: TeacherBatchAttendancePageProps) {
  const ctx = await requireTeacherPortal();
  const supabase = await createClient();
  const { id } = await params;
  const query = await searchParams;

  const selectedDate =
    query.date && /^\d{4}-\d{2}-\d{2}$/.test(query.date)
      ? query.date
      : getTodayInTimezone(ctx.institute.timezone);

  // RLS ensures this query ONLY succeeds if the teacher is actively assigned to this batch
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

  const [{ data: enrollmentRows }, { data: sessionRow }] = await Promise.all([
    supabase
      .from("batch_students")
      .select(
        `
        students!inner (
          id,
          student_code,
          full_name,
          photo_url,
          parent_phone,
          status,
          deleted_at
        )
      `
      )
      .eq("batch_id", batch.id)
      .eq("institute_id", ctx.institute.id)
      .eq("status", "active"),
    supabase
      .from("attendance_sessions")
      .select("id, attendance_date, submitted_at, status")
      .eq("batch_id", batch.id)
      .eq("institute_id", ctx.institute.id)
      .eq("attendance_date", selectedDate)
      .maybeSingle(),
  ]);

  const roster: AttendanceRosterStudent[] = (enrollmentRows ?? [])
    .map((row) => {
      const s = Array.isArray(row.students) ? row.students[0] : row.students;
      if (!s || s.deleted_at || s.status === "archived") return null;
      return {
        id: s.id as string,
        student_code: s.student_code as string,
        full_name: s.full_name as string,
        photo_url: (s.photo_url as string | null) ?? null,
        has_parent_contact: Boolean(
          s.parent_phone && String(s.parent_phone).trim().length >= 7
        ),
      };
    })
    .filter((s): s is AttendanceRosterStudent => s !== null)
    .sort((a, b) => a.full_name.localeCompare(b.full_name));

  let existingSession: ExistingSessionSummary | null = null;
  if (sessionRow) {
    const { data: recRows } = await supabase
      .from("attendance_records")
      .select("student_id, status")
      .eq("attendance_session_id", sessionRow.id)
      .eq("institute_id", ctx.institute.id);

    existingSession = {
      id: sessionRow.id,
      attendance_date: sessionRow.attendance_date,
      submitted_at: sessionRow.submitted_at,
      status: sessionRow.status,
      records: (recRows ?? []).map((r) => ({
        student_id: r.student_id,
        status: r.status as "present" | "absent",
      })),
    };
  }

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border bg-surface">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-9 w-9 rounded-lg bg-forest text-white flex items-center justify-center shrink-0">
              <BookOpenCheck className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-bold text-foreground truncate">
                {ctx.institute.name}
              </p>
              <p className="text-xs text-foreground-muted">
                Attendance • {ctx.profile.full_name || "Teacher"}
              </p>
            </div>
          </div>

          <form action={signOutAction}>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md text-xs font-medium text-foreground-secondary hover:text-danger hover:bg-danger-soft border border-border bg-surface transition-colors cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Sign out</span>
            </button>
          </form>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-foreground">
              {batch.name}
            </h1>
            <p className="text-sm text-foreground-muted mt-0.5">
              {batch.subjects?.name ?? "Subject"} • {batch.class_grade} •{" "}
              {roster.length} student(s)
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Badge variant="sage">Teacher: {ctx.profile.full_name || ctx.email}</Badge>
            <Link
              href={`/teacher/batches/${batch.id}`}
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md text-xs font-medium bg-surface border border-border-strong text-foreground hover:bg-surface-muted transition-colors"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Batch Roster</span>
            </Link>
          </div>
        </div>

        <Card className="bg-forest-soft/50 border-sage-border">
          <CardContent className="p-3.5 text-xs text-foreground-secondary">
            Submitting attendance automatically sends a status notification to
            each student&apos;s linked parent/guardian for both{" "}
            <strong className="text-foreground">Present</strong> and{" "}
            <strong className="text-foreground">Absent</strong> students.
          </CardContent>
        </Card>

        <AttendanceMarker
          batchId={batch.id}
          batchName={batch.name}
          selectedDate={selectedDate}
          roster={roster}
          existingSession={existingSession}
          basePath={`/teacher/batches/${batch.id}/attendance`}
        />
      </main>
    </div>
  );
}
