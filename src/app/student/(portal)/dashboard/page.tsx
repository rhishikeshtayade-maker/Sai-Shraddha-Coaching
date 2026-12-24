import type { Metadata } from "next";
import Link from "next/link";
import {
  GraduationCap,
  ClipboardCheck,
  FileSpreadsheet,
  Award,
  ArrowUpRight,
  AlertCircle,
  CalendarClock,
  Clock,
  MapPin,
  Sparkles,
} from "lucide-react";
import { getStudentPortalData } from "@/lib/student/portal-data";
import { getNextScheduledClass } from "@/lib/student/next-class";
import { getServerNowMs } from "@/lib/tests/grading";
import { createClient } from "@/lib/supabase/server";
import { formatTime12h } from "@/lib/validations/batch";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Alert } from "@/components/ui/alert";
import { StudentAvatar } from "@/components/student/student-avatar";
import { StudentBatchCards } from "@/components/student/batch-cards";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Student Dashboard",
};

export default async function StudentDashboardPage() {
  const data = await getStudentPortalData();
  const { student, institute, enrolledBatches, profile, email } = data;
  const displayName = student?.full_name || profile.full_name || "Student";
  const nextClass = getNextScheduledClass(enrolledBatches, institute.timezone);

  let attendanceValue = "Not available yet";
  let attendanceHelper = "View attendance details";
  let attendancePlaceholder = true;
  let upcomingTestsValue = "0";
  let upcomingTestsHelper = "No active or upcoming tests";
  let latestResultValue = "Not published yet";
  let latestResultHelper = "View published results";
  let latestResultPlaceholder = true;

  if (student) {
    const supabase = await createClient();
    const [{ data: attRows }, { data: testRows }, { data: resRows }] =
      await Promise.all([
        supabase
          .from("attendance_records")
          .select("status")
          .eq("student_id", student.id)
          .eq("institute_id", institute.id),
        supabase
          .from("tests")
          .select("id, status, ends_at")
          .eq("institute_id", institute.id)
          .is("deleted_at", null)
          .in("status", ["scheduled", "published"]),
        supabase
          .from("test_results")
          .select("obtained_marks, total_marks, percentage, published_at")
          .eq("student_id", student.id)
          .eq("institute_id", institute.id)
          .not("published_at", "is", null)
          .order("published_at", { ascending: false })
          .limit(1),
      ]);

    if (attRows && attRows.length > 0) {
      const present = attRows.filter((r) => r.status === "present").length;
      const pct = Math.round((present / attRows.length) * 100);
      attendanceValue = `${pct}%`;
      attendanceHelper = `${present} / ${attRows.length} classes present`;
      attendancePlaceholder = false;
    }

    const nowMs = getServerNowMs();
    const activeOrScheduled = (testRows ?? []).filter(
      (t) => !t.ends_at || new Date(t.ends_at).getTime() > nowMs
    );
    upcomingTestsValue = String(activeOrScheduled.length);
    upcomingTestsHelper =
      activeOrScheduled.length === 0
        ? "No active or upcoming tests"
        : `${activeOrScheduled.length} test(s) available or scheduled`;

    if (resRows && resRows.length > 0) {
      const r = resRows[0];
      latestResultValue = `${r.percentage}%`;
      latestResultHelper = `${r.obtained_marks} / ${r.total_marks} marks`;
      latestResultPlaceholder = false;
    }
  }

  const summaryCards = [
    {
      label: "My Batches",
      value: String(enrolledBatches.length),
      helper:
        enrolledBatches.length === 0
          ? "No batches enrolled yet"
          : `${enrolledBatches.length} active batch(es)`,
      icon: GraduationCap,
      tone: "bg-forest-soft text-forest",
      href: "/student/batches",
    },
    {
      label: "Attendance",
      value: attendanceValue,
      helper: attendanceHelper,
      icon: ClipboardCheck,
      tone: "bg-sage-soft text-sage",
      href: "/student/attendance",
      isPlaceholder: attendancePlaceholder,
    },
    {
      label: "Upcoming Tests",
      value: upcomingTestsValue,
      helper: upcomingTestsHelper,
      icon: FileSpreadsheet,
      tone: "bg-gold-soft text-gold",
      href: "/student/tests",
    },
    {
      label: "Latest Result",
      value: latestResultValue,
      helper: latestResultHelper,
      icon: Award,
      tone: "bg-forest-soft text-forest",
      href: "/student/tests",
      isPlaceholder: latestResultPlaceholder,
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-border">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-bold text-foreground tracking-tight truncate">
            Welcome, {displayName}
          </h1>
          <p className="text-sm text-foreground-muted mt-0.5 truncate">
            {institute.name}
            {student ? ` • ${student.student_code}` : ""}
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <Badge variant="forest">Academic Year {institute.academic_year}</Badge>
        </div>
      </div>

      {/* Motivational Academic Banner */}
      <div className="rounded-xl border border-sage-border bg-sage-soft/60 px-5 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="h-9 w-9 rounded-lg bg-forest text-white flex items-center justify-center shrink-0 mt-0.5">
            <Sparkles className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <p className="text-sm font-semibold text-foreground">
              Stay consistent, stay curious.
            </p>
            <p className="text-xs text-foreground-secondary mt-0.5">
              Review your class schedule, prepare ahead for upcoming sessions, and track your academic progress in one place.
            </p>
          </div>
        </div>
        <Link
          href="/student/batches"
          className="inline-flex items-center justify-center gap-1.5 h-9 px-4 rounded-lg text-xs font-semibold bg-forest text-white hover:bg-forest-hover transition-colors shrink-0"
        >
          <span>View My Batches</span>
          <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>

      {!student ? (
        <Alert variant="warning" title="Student Record Not Linked">
          <div className="flex items-start gap-2">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>
              Your account ({email}) is signed in, but no active student record
              is linked yet. Please contact {institute.name}.
            </span>
          </div>
        </Alert>
      ) : (
        <>
          {/* Summary Cards */}
          <section aria-label="Academic overview">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {summaryCards.map((card) => {
                const Icon = card.icon;
                return (
                  <Link key={card.label} href={card.href} className="block group">
                    <Card className="h-full group-hover:border-sage-border transition-colors">
                      <CardContent className="p-4">
                        <div className="flex items-start justify-between gap-3">
                          <div className="space-y-1 min-w-0">
                            <p className="text-xs font-medium text-foreground-muted">
                              {card.label}
                            </p>
                            <p
                              className={`font-bold tracking-tight ${
                                card.isPlaceholder
                                  ? "text-sm text-foreground-secondary pt-1"
                                  : "text-2xl text-foreground tabular-nums"
                              }`}
                            >
                              {card.value}
                            </p>
                          </div>
                          <div
                            className={`h-9 w-9 rounded-lg flex items-center justify-center shrink-0 ${card.tone}`}
                          >
                            <Icon className="h-4 w-4" aria-hidden="true" />
                          </div>
                        </div>
                        <p className="text-[11px] text-foreground-muted mt-3 flex items-center justify-between">
                          <span>{card.helper}</span>
                          <ArrowUpRight
                            className="h-3 w-3 text-forest opacity-70 group-hover:opacity-100"
                            aria-hidden="true"
                          />
                        </p>
                      </CardContent>
                    </Card>
                  </Link>
                );
              })}
            </div>
          </section>

          {/* Main Content Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Left: My Batches */}
            <div className="lg:col-span-8">
              <Card>
                <CardHeader className="flex flex-row items-center justify-between gap-2">
                  <div>
                    <CardTitle>My Batches</CardTitle>
                    <CardDescription>
                      Subjects, teachers, schedules, and details for your enrolled batches
                    </CardDescription>
                  </div>
                  <Link
                    href="/student/batches"
                    className="inline-flex items-center gap-1 text-xs font-medium text-forest hover:underline shrink-0"
                  >
                    <span>All batches</span>
                    <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </CardHeader>
                <CardContent>
                  <StudentBatchCards batches={enrolledBatches} />
                </CardContent>
              </Card>
            </div>

            {/* Right: Next Class & Profile Card */}
            <div className="lg:col-span-4 space-y-6">
              {/* Next Class Card */}
              <Card>
                <CardHeader className="flex flex-row items-center justify-between gap-2">
                  <div>
                    <CardTitle className="text-base">Next Class</CardTitle>
                    <CardDescription>Upcoming scheduled session</CardDescription>
                  </div>
                  <CalendarClock className="h-4 w-4 text-forest" aria-hidden="true" />
                </CardHeader>
                <CardContent>
                  {!nextClass ? (
                    <p className="text-xs text-foreground-muted">
                      Not available yet. Your next scheduled class will appear here once you are enrolled in an active batch.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      <div className="p-3.5 rounded-lg bg-forest-soft/70 border border-sage-border space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-sm font-semibold text-foreground">
                            {nextClass.batch.name}
                          </p>
                          <Badge variant={nextClass.isToday ? "success" : "sage"}>
                            {nextClass.isToday ? "Today" : nextClass.dayName}
                          </Badge>
                        </div>
                        <p className="text-xs text-foreground-secondary">
                          {nextClass.batch.subject_name} • {nextClass.batch.class_grade}
                        </p>
                        <div className="space-y-1 pt-1 text-xs text-foreground-secondary">
                          <p className="flex items-center gap-1.5">
                            <Clock className="h-3.5 w-3.5 text-forest" />
                            <span className="tabular-nums font-medium text-foreground">
                              {formatTime12h(nextClass.batch.start_time)} –{" "}
                              {formatTime12h(nextClass.batch.end_time)}
                            </span>
                          </p>
                          {nextClass.batch.room && (
                            <p className="flex items-center gap-1.5">
                              <MapPin className="h-3.5 w-3.5 text-forest" />
                              <span>Classroom: {nextClass.batch.room}</span>
                            </p>
                          )}
                        </div>
                      </div>

                      <Link
                        href={`/student/batches/${nextClass.batch.id}`}
                        className="w-full h-9 px-3 inline-flex items-center justify-center gap-1.5 rounded-lg text-xs font-medium bg-surface border border-border-strong text-foreground hover:bg-surface-muted transition-colors"
                      >
                        <span>View Batch Details</span>
                        <ArrowUpRight className="h-3.5 w-3.5 text-forest" aria-hidden="true" />
                      </Link>
                    </div>
                  )}
                </CardContent>
              </Card>

              {/* Profile Card */}
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">My Profile</CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="flex items-center gap-3">
                    <StudentAvatar
                      name={displayName}
                      photoUrl={student.photo_url || profile.avatar_url}
                      size="lg"
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-foreground truncate">
                        {student.full_name}
                      </p>
                      <p className="font-mono text-xs text-foreground-muted">
                        {student.student_code}
                      </p>
                    </div>
                  </div>

                  <dl className="space-y-2 text-xs border-t border-border pt-3">
                    <div className="flex justify-between gap-2">
                      <dt className="text-foreground-muted">Class / Grade</dt>
                      <dd className="font-medium text-foreground text-right">
                        {student.class_grade}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-foreground-muted">School</dt>
                      <dd className="text-foreground text-right truncate max-w-[180px]">
                        {student.school || "—"}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-foreground-muted">Institute</dt>
                      <dd className="text-foreground text-right truncate max-w-[180px]">
                        {institute.name}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-foreground-muted">Academic Year</dt>
                      <dd className="text-foreground text-right">
                        {institute.academic_year}
                      </dd>
                    </div>
                  </dl>

                  <Link
                    href="/student/profile"
                    className="w-full h-9 px-3 inline-flex items-center justify-center gap-1.5 rounded-lg text-xs font-semibold bg-forest text-white hover:bg-forest-hover transition-colors"
                  >
                    <span>View Full Profile</span>
                    <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </CardContent>
              </Card>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
