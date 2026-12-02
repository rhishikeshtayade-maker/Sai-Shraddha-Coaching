import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, ClipboardCheck, Layers } from "lucide-react";
import { requireAdminWithInstitute } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import {
  AdminBatchSelector,
  type AdminAttendanceBatchOption,
  type AdminAttendanceClassOption,
} from "@/components/attendance/admin-batch-selector";
import {
  AttendanceMarker,
  type AttendanceRosterStudent,
  type ExistingSessionSummary,
} from "@/components/attendance/attendance-marker";

export const instant = false;

export const metadata: Metadata = {
  title: "Mark Attendance",
};

interface AdminMarkAttendancePageProps {
  searchParams: Promise<{
    classId?: string;
    batchId?: string;
    date?: string;
  }>;
}

function getTodayInTimezone(timezone: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone || "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

export default async function AdminMarkAttendancePage({
  searchParams,
}: AdminMarkAttendancePageProps) {
  const ctx = await requireAdminWithInstitute();
  const supabase = await createClient();
  const query = await searchParams;

  const selectedDate =
    query.date && /^\d{4}-\d{2}-\d{2}$/.test(query.date)
      ? query.date
      : getTodayInTimezone(ctx.institute.timezone);

  const [{ data: classRows }, { data: batchRows }] = await Promise.all([
    supabase
      .from("classes")
      .select("id, name, section, academic_year")
      .eq("institute_id", ctx.institute.id)
      .eq("status", "active")
      .is("deleted_at", null)
      .order("name", { ascending: true }),
    supabase
      .from("batches")
      .select("id, name, class_id, subjects ( name )")
      .eq("institute_id", ctx.institute.id)
      .eq("status", "active")
      .is("deleted_at", null)
      .order("name", { ascending: true }),
  ]);

  const classes: AdminAttendanceClassOption[] = (classRows ?? []).map((c) => ({
    id: c.id,
    name: c.name,
    section: c.section,
    academic_year: c.academic_year,
  }));

  const batches: AdminAttendanceBatchOption[] = (batchRows ?? []).map((b) => {
    const subj = Array.isArray(b.subjects) ? b.subjects[0] : b.subjects;
    return {
      id: b.id,
      name: b.name,
      class_id: b.class_id,
      subject_name: (subj?.name as string | undefined) ?? null,
    };
  });

  const requestedClassId = (query.classId ?? "").trim();
  const selectedClass =
    classes.find((c) => c.id === requestedClassId) ?? null;

  const requestedBatchId = (query.batchId ?? "").trim();
  const selectedBatch =
    selectedClass &&
    batches.find(
      (b) => b.id === requestedBatchId && b.class_id === selectedClass.id
    )
      ? batches.find(
          (b) => b.id === requestedBatchId && b.class_id === selectedClass.id
        )!
      : null;

  let roster: AttendanceRosterStudent[] = [];
  let existingSession: ExistingSessionSummary | null = null;

  if (selectedBatch) {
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
        .eq("batch_id", selectedBatch.id)
        .eq("institute_id", ctx.institute.id)
        .eq("status", "active"),
      supabase
        .from("attendance_sessions")
        .select("id, attendance_date, submitted_at, status")
        .eq("batch_id", selectedBatch.id)
        .eq("institute_id", ctx.institute.id)
        .eq("attendance_date", selectedDate)
        .maybeSingle(),
    ]);

    roster = (enrollmentRows ?? [])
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
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Mark Batch Attendance"
        description="Select an academic class and batch to mark attendance for enrolled students."
        actions={
          <Link
            href="/admin/attendance"
            className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg text-sm font-medium bg-surface border border-border-strong text-foreground hover:bg-surface-muted transition-colors"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Back to Attendance</span>
          </Link>
        }
      />

      <AdminBatchSelector
        classes={classes}
        batches={batches}
        selectedClassId={selectedClass?.id ?? ""}
        selectedBatchId={selectedBatch?.id ?? ""}
        selectedDate={selectedDate}
      />

      {!selectedClass ? (
        <Card>
          <CardContent className="p-6">
            <EmptyState
              icon={ClipboardCheck}
              title="Select an academic class to begin"
              description="Choose a class above to view its active batches and mark attendance."
            />
          </CardContent>
        </Card>
      ) : !selectedBatch ? (
        <Card>
          <CardContent className="p-6">
            <EmptyState
              icon={Layers}
              title={`Select a batch in ${selectedClass.name}${
                selectedClass.section ? ` (${selectedClass.section})` : ""
              }`}
              description="Only batches assigned to this class are listed. Select a batch above to load its enrolled students."
            />
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 rounded-xl bg-sage/40 border border-sage-border">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <Badge variant="sage">
                {selectedClass.name}
                {selectedClass.section ? ` (${selectedClass.section})` : ""}
              </Badge>
              <span className="font-semibold text-foreground">
                {selectedBatch.name}
              </span>
              {selectedBatch.subject_name && (
                <span className="text-xs text-foreground-muted">
                  • {selectedBatch.subject_name}
                </span>
              )}
            </div>
            <span className="text-xs font-medium text-foreground-muted">
              {roster.length} enrolled student{roster.length === 1 ? "" : "s"}
            </span>
          </div>

          {existingSession && (
            <div className="flex justify-end">
              <Link
                href={`/admin/attendance/${existingSession.id}`}
                className="text-xs font-semibold text-forest hover:underline"
              >
                Need to make a correction? Manage this session &rarr;
              </Link>
            </div>
          )}

          <AttendanceMarker
            batchId={selectedBatch.id}
            batchName={selectedBatch.name}
            selectedDate={selectedDate}
            roster={roster}
            existingSession={existingSession}
            basePath={`/admin/attendance/mark?classId=${selectedClass.id}&batchId=${selectedBatch.id}`}
          />
        </div>
      )}
    </div>
  );
}
