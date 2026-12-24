import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, ArrowRight, CalendarClock, CheckCircle2, FileSpreadsheet, Play } from "lucide-react";
import { getStudentPortalData } from "@/lib/student/portal-data";
import { getServerNowMs } from "@/lib/tests/grading";
import { createClient } from "@/lib/supabase/server";
import { formatDateTimeIST } from "@/lib/date-format";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Tests & Results",
};

export default async function StudentTestsPage() {
  const data = await getStudentPortalData();
  const supabase = await createClient();

  if (!data.student) {
    return (
      <div className="space-y-6">
        <PageHeader title="Tests & Results" />
        <Card>
          <CardContent className="p-6">
            <EmptyState
              icon={FileSpreadsheet}
              title="Student profile not linked"
              description="Link your enrollment code to view assigned tests and results."
            />
          </CardContent>
        </Card>
      </div>
    );
  }

  const [{ data: testRows }, { data: attemptRows }, { data: resultRows }] =
    await Promise.all([
      supabase
        .from("tests")
        .select(
          `
          id,
          title,
          subject,
          chapter,
          test_type,
          duration_minutes,
          total_questions,
          total_marks,
          starts_at,
          ends_at,
          exam_date,
          status,
          batches ( name )
        `
        )
        .eq("institute_id", data.institute.id)
        .is("deleted_at", null)
        .in("status", ["scheduled", "published", "completed"])
        .order("created_at", { ascending: false }),
      supabase
        .from("test_attempts")
        .select("id, test_id, status")
        .eq("student_id", data.student.id)
        .eq("institute_id", data.institute.id),
      supabase
        .from("test_results")
        .select("id, test_id, obtained_marks, total_marks, percentage, result_status, published_at")
        .eq("student_id", data.student.id)
        .eq("institute_id", data.institute.id)
        .not("published_at", "is", null),
    ]);

  const resultByTest = new Map((resultRows ?? []).map((r) => [r.test_id, r]));
  const attemptsByTest = new Map<string, { status: string }[]>();
  for (const a of attemptRows ?? []) {
    const cur = attemptsByTest.get(a.test_id) ?? [];
    cur.push(a);
    attemptsByTest.set(a.test_id, cur);
  }

  const now = getServerNowMs();
  const tests = testRows ?? [];

  const availableTests = tests.filter((t) => {
    if (t.test_type !== "online_mcq" || t.status !== "published") return false;
    if (t.starts_at && new Date(t.starts_at).getTime() > now) return false;
    if (t.ends_at && new Date(t.ends_at).getTime() <= now) return false;
    const atts = attemptsByTest.get(t.id) ?? [];
    const hasSubmitted = atts.some(
      (a) => a.status === "submitted" || a.status === "auto_submitted"
    );
    return !hasSubmitted;
  });

  const upcomingTests = tests.filter((t) => {
    if (t.status === "scheduled") return true;
    if (t.status === "published" && t.starts_at && new Date(t.starts_at).getTime() > now) {
      return true;
    }
    return false;
  });

  const completedOrPublished = tests.filter((t) => {
    const atts = attemptsByTest.get(t.id) ?? [];
    const hasSubmitted = atts.some(
      (a) => a.status === "submitted" || a.status === "auto_submitted"
    );
    return hasSubmitted || resultByTest.has(t.id) || t.status === "completed";
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Tests & Results"
        description={`${data.institute.name} • Academic Year ${data.institute.academic_year}`}
        actions={
          <Link
            href="/student/dashboard"
            className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg text-sm font-medium bg-surface border border-border-strong text-foreground hover:bg-surface-muted transition-colors"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Back to Dashboard</span>
          </Link>
        }
      />

      {/* Available Online Tests */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Play className="h-4 w-4 text-forest" />
            <span>Available Tests ({availableTests.length})</span>
          </CardTitle>
          <CardDescription>
            Active online MCQ tests open for your batch
          </CardDescription>
        </CardHeader>
        <CardContent>
          {availableTests.length === 0 ? (
            <p className="text-sm text-foreground-muted">
              No active online tests right now.
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {availableTests.map((t) => {
                const batch = Array.isArray(t.batches) ? t.batches[0] : t.batches;
                return (
                  <div
                    key={t.id}
                    className="p-4 rounded-xl border border-sage-border bg-forest-soft/50 flex flex-col justify-between gap-3"
                  >
                    <div>
                      <p className="text-sm font-bold text-foreground">{t.title}</p>
                      <p className="text-xs text-foreground-muted mt-0.5">
                        {t.subject} • {batch?.name ?? "Batch"}
                      </p>
                      <p className="text-xs text-foreground-secondary mt-1.5">
                        {t.total_questions} MCQs • {t.total_marks} marks • {t.duration_minutes} mins
                      </p>
                    </div>
                    <Link
                      href={`/student/tests/${t.id}`}
                      className="inline-flex items-center justify-center gap-1.5 h-9 px-3.5 rounded-lg bg-forest text-white text-xs font-semibold hover:bg-forest-hover transition-colors"
                    >
                      <span>Open Test</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Upcoming Tests */}
      {upcomingTests.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <CalendarClock className="h-4 w-4 text-forest" />
              <span>Upcoming Tests ({upcomingTests.length})</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="divide-y divide-border p-0">
            {upcomingTests.map((t) => (
              <div key={t.id} className="p-4 flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-foreground">{t.title}</p>
                  <p className="text-xs text-foreground-muted">
                    {t.subject} •{" "}
                    {t.starts_at
                      ? `Starts ${formatDateTimeIST(t.starts_at)}`
                      : "Scheduled"}
                  </p>
                </div>
                <Badge variant="sage">Scheduled</Badge>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Completed Tests & Published Results */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <CheckCircle2 className="h-4 w-4 text-success" />
            <span>Completed Tests &amp; Published Results ({completedOrPublished.length})</span>
          </CardTitle>
        </CardHeader>
        <CardContent>
          {completedOrPublished.length === 0 ? (
            <EmptyState
              icon={FileSpreadsheet}
              title="No completed tests yet"
              description="Your submitted tests and published scores will appear here."
            />
          ) : (
            <div className="divide-y divide-border -mx-6 -mb-6">
              {completedOrPublished.map((t) => {
                const res = resultByTest.get(t.id);
                return (
                  <div
                    key={t.id}
                    className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div>
                      <p className="text-sm font-semibold text-foreground">{t.title}</p>
                      <p className="text-xs text-foreground-muted">
                        {t.subject} •{" "}
                        {t.test_type === "offline_exam"
                          ? "Offline Examination"
                          : "Online MCQ"}
                      </p>
                    </div>
                    <div className="flex items-center gap-2.5">
                      {res ? (
                        <>
                          <span className="text-sm font-bold tabular-nums">
                            {res.obtained_marks} / {res.total_marks} ({res.percentage}%)
                          </span>
                          <Badge
                            variant={
                              res.result_status === "pass" ? "success" : "danger"
                            }
                          >
                            {res.result_status.toUpperCase()}
                          </Badge>
                        </>
                      ) : (
                        <Badge variant="warning">Result Pending</Badge>
                      )}
                      {t.test_type === "online_mcq" && (
                        <Link
                          href={`/student/tests/${t.id}`}
                          className="text-xs font-semibold text-forest hover:underline"
                        >
                          View
                        </Link>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
