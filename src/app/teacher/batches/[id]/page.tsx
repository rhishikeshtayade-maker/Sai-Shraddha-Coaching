import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowLeft,
  CalendarDays,
  Clock,
  MapPin,
  Users,
  BookOpenCheck,
  LogOut,
} from "lucide-react";
import { requireTeacherPortal } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { signOutAction } from "@/lib/auth/actions";
import { DAY_LABELS, formatTime12h } from "@/lib/validations/batch";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import type { BatchWithSubject } from "@/types/database";

export const instant = false;

export const metadata: Metadata = {
  title: "Batch Roster — Teacher Portal",
};

interface TeacherBatchDetailPageProps {
  params: Promise<{ id: string }>;
}

export default async function TeacherBatchDetailPage({
  params,
}: TeacherBatchDetailPageProps) {
  const ctx = await requireTeacherPortal();
  const supabase = await createClient();
  const { id } = await params;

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

  const { data: enrollmentRows } = await supabase
    .from("batch_students")
    .select(
      `
      enrolled_at,
      students!inner (
        id,
        student_code,
        full_name,
        class_grade,
        status,
        deleted_at
      )
    `
    )
    .eq("batch_id", batch.id)
    .eq("institute_id", ctx.institute.id)
    .eq("status", "active")
    .order("enrolled_at", { ascending: false });

  const students = (enrollmentRows ?? [])
    .map((row) => {
      const s = Array.isArray(row.students) ? row.students[0] : row.students;
      if (!s || s.deleted_at || s.status === "archived") return null;
      return {
        id: s.id as string,
        student_code: s.student_code as string,
        full_name: s.full_name as string,
        class_grade: s.class_grade as string,
        enrolled_at: row.enrolled_at as string,
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border bg-surface">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-9 w-9 rounded-lg bg-forest text-white flex items-center justify-center shrink-0">
              <BookOpenCheck className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-bold text-foreground truncate">
                {ctx.institute.name}
              </p>
              <p className="text-xs text-foreground-muted">Teacher Portal</p>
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

      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-foreground">
              {batch.name}
            </h1>
            <p className="text-sm text-foreground-muted mt-0.5">
              {batch.subjects?.name ?? "Subject"} • {batch.class_grade}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Badge variant={batch.status === "active" ? "success" : "warning"}>
              {batch.status === "active" ? "Active" : "Inactive"}
            </Badge>
            <Link
              href={`/teacher/batches/${batch.id}/attendance`}
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md text-xs font-semibold bg-forest text-white hover:bg-forest-hover transition-colors"
            >
              <span>Mark Attendance</span>
            </Link>
            <Link
              href="/teacher/dashboard"
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md text-xs font-medium bg-surface border border-border-strong text-foreground hover:bg-surface-muted transition-colors"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>My Batches</span>
            </Link>
          </div>
        </div>

        <Card>
          <CardContent className="p-5 grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm">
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
                  {formatTime12h(batch.start_time)} –{" "}
                  {formatTime12h(batch.end_time)}
                </p>
              </div>
            </div>
            <div className="flex items-start gap-2.5">
              <MapPin className="h-4 w-4 text-forest mt-0.5 shrink-0" />
              <div>
                <p className="text-xs text-foreground-muted">Room</p>
                <p className="font-medium text-foreground mt-0.5">
                  {batch.room || "Not assigned"}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Enrolled Students ({students.length})</CardTitle>
            <CardDescription>
              Students enrolled in this batch (attendance and test entry unlock in Phases 3–4)
            </CardDescription>
          </CardHeader>
          <CardContent>
            {students.length === 0 ? (
              <EmptyState
                icon={Users}
                title="No students enrolled in this batch"
                description="Your institute admin can assign students to this batch."
              />
            ) : (
              <div className="divide-y divide-border">
                {students.map((s) => (
                  <div
                    key={s.id}
                    className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
                  >
                    <div>
                      <p className="text-sm font-semibold text-foreground">
                        {s.full_name}
                      </p>
                      <p className="text-xs text-foreground-muted">
                        <span className="font-mono">{s.student_code}</span> •{" "}
                        {s.class_grade}
                      </p>
                    </div>
                    <Badge variant="default">Enrolled</Badge>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </main>
    </div>
  );
}
