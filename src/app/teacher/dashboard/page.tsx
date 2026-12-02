import type { Metadata } from "next";
import Link from "next/link";
import {
  GraduationCap,
  LogOut,
  Clock,
  ArrowUpRight,
  BookOpenCheck,
} from "lucide-react";
import { requireTeacherPortal } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { signOutAction } from "@/lib/auth/actions";
import { DAY_LABELS, formatTime12h } from "@/lib/validations/batch";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { RedeemCodeForm } from "@/components/onboarding/redeem-code-form";

export const instant = false;

export const metadata: Metadata = {
  title: "Teacher Portal",
};

export default async function TeacherDashboardPage() {
  const ctx = await requireTeacherPortal();
  const supabase = await createClient();

  const { data: assignmentRows } = await supabase
    .from("batch_teachers")
    .select(
      `
      assigned_at,
      batches!inner (
        id,
        name,
        class_grade,
        days_of_week,
        start_time,
        end_time,
        room,
        status,
        deleted_at,
        subjects ( name )
      )
    `
    )
    .eq("teacher_id", ctx.userId)
    .eq("institute_id", ctx.institute.id)
    .eq("status", "active");

  const assignedBatches = (assignmentRows ?? [])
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
        status: b.status as string,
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
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-foreground">
              Welcome, {ctx.profile.full_name || "Teacher"}
            </h1>
            <p className="text-sm text-foreground-muted mt-0.5">
              Academic Year {ctx.institute.academic_year} • {assignedBatches.length} assigned batch(es)
            </p>
          </div>
          <Badge variant="sage">Teacher Access</Badge>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8">
            <Card>
              <CardHeader>
                <CardTitle>My Assigned Batches</CardTitle>
                <CardDescription>
                  You can view students and manage academics only for batches assigned to you
                </CardDescription>
              </CardHeader>
              <CardContent>
                {assignedBatches.length === 0 ? (
                  <EmptyState
                    icon={GraduationCap}
                    title="No batches assigned yet"
                    description="Use a batch invitation code from your institute admin to access your assigned classes."
                  />
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {assignedBatches.map((batch) => (
                      <div
                        key={batch.id}
                        className="p-4 rounded-lg border border-border hover:border-sage-border transition-colors flex flex-col justify-between gap-3"
                      >
                        <div className="space-y-2">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <Link
                                href={`/teacher/batches/${batch.id}`}
                                className="text-sm font-semibold text-foreground hover:text-forest"
                              >
                                {batch.name}
                              </Link>
                              <p className="text-xs text-foreground-muted">
                                {batch.subject_name} • {batch.class_grade}
                              </p>
                            </div>
                            <Link
                              href={`/teacher/batches/${batch.id}`}
                              aria-label={`Open ${batch.name}`}
                              className="text-forest hover:opacity-80"
                            >
                              <ArrowUpRight className="h-4 w-4 shrink-0" />
                            </Link>
                          </div>
                          <div className="flex flex-wrap items-center gap-2 text-xs text-foreground-secondary">
                            <span className="inline-flex items-center gap-1">
                              <Clock className="h-3.5 w-3.5 text-sage" />
                              {formatTime12h(batch.start_time)} –{" "}
                              {formatTime12h(batch.end_time)}
                            </span>
                            <span>•</span>
                            <span>
                              {batch.days_of_week
                                .map((d) => DAY_LABELS[d] ?? d)
                                .join(", ")}
                            </span>
                            {batch.room && (
                              <>
                                <span>•</span>
                                <span>Room {batch.room}</span>
                              </>
                            )}
                          </div>
                        </div>

                        <div className="pt-2 border-t border-border flex items-center justify-between gap-2">
                          <Link
                            href={`/teacher/batches/${batch.id}`}
                            className="text-xs font-medium text-foreground-secondary hover:text-foreground hover:underline"
                          >
                            View Roster
                          </Link>
                          <Link
                            href={`/teacher/batches/${batch.id}/attendance`}
                            className="inline-flex items-center justify-center h-8 px-3 rounded-md text-xs font-semibold bg-forest text-white hover:bg-forest-hover transition-colors"
                          >
                            Mark Attendance
                          </Link>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          <div className="lg:col-span-4">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Join Another Batch</CardTitle>
                <CardDescription>
                  Redeem a batch-specific code from your institute admin
                </CardDescription>
              </CardHeader>
              <CardContent>
                <RedeemCodeForm />
              </CardContent>
            </Card>
          </div>
        </div>
      </main>
    </div>
  );
}
