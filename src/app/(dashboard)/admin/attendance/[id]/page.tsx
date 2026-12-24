import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { z } from "zod";
import { requireAdminWithInstitute } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { formatDateIST, formatDateTimeIST } from "@/lib/date-format";
import { Alert } from "@/components/ui/alert";
import { PageHeader } from "@/components/ui/page-header";
import { Badge } from "@/components/ui/badge";
import {
  AdminSessionManager,
  type AdminAttendanceRecordItem,
} from "@/components/attendance/admin-session-manager";
import type { AttendanceStatusValue } from "@/lib/validations/attendance";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Attendance Session",
};

interface AdminAttendanceDetailPageProps {
  params: Promise<{ id: string }>;
}

const uuidSchema = z.string().uuid();

export default async function AdminAttendanceDetailPage({
  params,
}: AdminAttendanceDetailPageProps) {
  const ctx = await requireAdminWithInstitute();
  const supabase = await createClient();
  const { id } = await params;

  if (!uuidSchema.safeParse(id).success) {
    notFound();
  }

  // Query attendance_sessions flat (no `batches!inner`) so historical sessions
  // remain accessible even if their batch was soft-deleted (batches RLS hides
  // rows where deleted_at IS NOT NULL).
  const { data: session, error: sessionError } = await supabase
    .from("attendance_sessions")
    .select("id, batch_id, attendance_date, status, submitted_at, marked_by")
    .eq("id", id)
    .eq("institute_id", ctx.institute.id)
    .maybeSingle();

  if (sessionError) {
    console.error(
      "[admin/attendance/[id]] failed to load attendance session:",
      {
        sessionId: id,
        instituteId: ctx.institute.id,
        code: sessionError.code,
        message: sessionError.message,
      }
    );
    return (
      <div className="space-y-6">
        <PageHeader
          title="Attendance Session"
          actions={
            <Link
              href="/admin/attendance"
              className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg text-sm font-medium bg-surface border border-border-strong text-foreground hover:bg-surface-muted transition-colors"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>All Sessions</span>
            </Link>
          }
        />
        <Alert variant="error" title="Unable to load attendance session">
          {sessionError.message ||
            "A database error occurred while loading this attendance session."}
        </Alert>
      </div>
    );
  }

  if (!session) {
    notFound();
  }

  const [
    { data: batchRow, error: batchError },
    { data: recRows, error: recError },
    { data: markerProfile, error: markerError },
  ] = await Promise.all([
    supabase
      .from("batches")
      .select("id, name, class_grade")
      .eq("id", session.batch_id)
      .eq("institute_id", ctx.institute.id)
      .maybeSingle(),
    // Query attendance_records flat (no `students!inner`) so records for
    // soft-deleted/archived students are not silently dropped by RLS joins.
    supabase
      .from("attendance_records")
      .select("id, student_id, status")
      .eq("attendance_session_id", session.id)
      .eq("institute_id", ctx.institute.id),
    session.marked_by
      ? supabase
          .from("profiles")
          .select("full_name, email")
          .eq("id", session.marked_by)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ]);

  if (batchError) {
    console.error("[admin/attendance/[id]] failed to load batch metadata:", {
      sessionId: session.id,
      batchId: session.batch_id,
      code: batchError.code,
      message: batchError.message,
    });
  }
  if (recError) {
    console.error("[admin/attendance/[id]] failed to load attendance records:", {
      sessionId: session.id,
      code: recError.code,
      message: recError.message,
    });
  }
  if (markerError) {
    console.error("[admin/attendance/[id]] failed to load marker profile:", {
      sessionId: session.id,
      markedBy: session.marked_by,
      code: markerError.code,
      message: markerError.message,
    });
  }

  const studentIds = Array.from(
    new Set((recRows ?? []).map((r) => r.student_id as string))
  );

  const studentMap = new Map<
    string,
    { student_code: string; full_name: string }
  >();
  if (studentIds.length > 0 && !recError) {
    const { data: studentRows, error: studentsError } = await supabase
      .from("students")
      .select("id, student_code, full_name")
      .in("id", studentIds)
      .eq("institute_id", ctx.institute.id);

    if (studentsError) {
      console.error(
        "[admin/attendance/[id]] failed to load student metadata:",
        {
          sessionId: session.id,
          code: studentsError.code,
          message: studentsError.message,
        }
      );
    } else {
      for (const s of studentRows ?? []) {
        studentMap.set(s.id as string, {
          student_code: (s.student_code as string) ?? "",
          full_name: (s.full_name as string) ?? "Student",
        });
      }
    }
  }

  const records: AdminAttendanceRecordItem[] = (recRows ?? [])
    .map((r) => {
      const s = studentMap.get(r.student_id as string);
      return {
        id: r.id,
        student_id: r.student_id,
        student_code: s?.student_code ?? "",
        student_name: s?.full_name ?? "Student (archived)",
        status: r.status as AttendanceStatusValue,
      };
    })
    .sort((a, b) => a.student_name.localeCompare(b.student_name));

  const batchTitle = batchRow?.name ?? "Batch (archived)";
  const markerName =
    markerProfile?.full_name || markerProfile?.email || "Staff";

  return (
    <div className="space-y-6">
      <PageHeader
        title={`${batchTitle} — ${formatDateIST(session.attendance_date)}`}
        description={`Marked by ${markerName} on ${formatDateTimeIST(
          session.submitted_at
        )}`}
        actions={
          <div className="flex items-center gap-2">
            <Badge
              variant={session.status === "corrected" ? "warning" : "success"}
            >
              {session.status}
            </Badge>
            <Link
              href="/admin/attendance"
              className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg text-sm font-medium bg-surface border border-border-strong text-foreground hover:bg-surface-muted transition-colors"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>All Sessions</span>
            </Link>
          </div>
        }
      />

      {recError ? (
        <Alert variant="error" title="Unable to load attendance records">
          {recError.message ||
            "A database error occurred while loading student attendance rows."}
        </Alert>
      ) : (
        <AdminSessionManager sessionId={session.id} records={records} />
      )}
    </div>
  );
}
