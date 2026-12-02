import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { requireAdminWithInstitute } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/page-header";
import { Badge } from "@/components/ui/badge";
import {
  AdminSessionManager,
  type AdminAttendanceRecordItem,
} from "@/components/attendance/admin-session-manager";
import type { AttendanceStatusValue } from "@/lib/validations/attendance";

export const instant = false;

export const metadata: Metadata = {
  title: "Attendance Session",
};

interface AdminAttendanceDetailPageProps {
  params: Promise<{ id: string }>;
}

export default async function AdminAttendanceDetailPage({
  params,
}: AdminAttendanceDetailPageProps) {
  const ctx = await requireAdminWithInstitute();
  const supabase = await createClient();
  const { id } = await params;

  const { data: session, error } = await supabase
    .from("attendance_sessions")
    .select(
      `
      id,
      attendance_date,
      status,
      submitted_at,
      marked_by,
      batches!inner ( id, name, class_grade )
    `
    )
    .eq("id", id)
    .eq("institute_id", ctx.institute.id)
    .single();

  if (error || !session) {
    notFound();
  }

  const batch = Array.isArray(session.batches)
    ? session.batches[0]
    : session.batches;

  const [{ data: recRows }, { data: markerProfile }] = await Promise.all([
    supabase
      .from("attendance_records")
      .select(
        `
        id,
        student_id,
        status,
        students!inner ( student_code, full_name )
      `
      )
      .eq("attendance_session_id", session.id)
      .eq("institute_id", ctx.institute.id),
    session.marked_by
      ? supabase
          .from("profiles")
          .select("full_name, email")
          .eq("id", session.marked_by)
          .maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  const records: AdminAttendanceRecordItem[] = (recRows ?? [])
    .map((r) => {
      const s = Array.isArray(r.students) ? r.students[0] : r.students;
      return {
        id: r.id,
        student_id: r.student_id,
        student_code: (s?.student_code as string) ?? "",
        student_name: (s?.full_name as string) ?? "Student",
        status: r.status as AttendanceStatusValue,
      };
    })
    .sort((a, b) => a.student_name.localeCompare(b.student_name));

  const markerName =
    markerProfile?.full_name || markerProfile?.email || "Staff";

  return (
    <div className="space-y-6">
      <PageHeader
        title={`${batch?.name ?? "Batch"} — ${new Date(
          session.attendance_date
        ).toLocaleDateString("en-IN", { dateStyle: "medium" })}`}
        description={`Marked by ${markerName} on ${new Date(
          session.submitted_at
        ).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}`}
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

      <AdminSessionManager sessionId={session.id} records={records} />
    </div>
  );
}
