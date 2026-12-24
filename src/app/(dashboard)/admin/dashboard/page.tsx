import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { formatDateIST, formatDateTimeIST } from "@/lib/date-format";
import {
  Users,
  UserCheck,
  UserX,
  GraduationCap,
  IndianRupee,
  Clock,
  FileSpreadsheet,
  CalendarDays,
  Activity,
  Plus,
  ArrowUpRight,
} from "lucide-react";
import { requireAdminWithInstitute } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import {
  calculateMonthlyCollectedFees,
  formatINR,
  getCalendarMonthBounds,
} from "@/lib/fees/currency";
import {
  calculatePendingFees,
  countTodayAttendance,
  countUpcomingTests,
  getTodayIsoDateInTimeZone,
} from "@/lib/dashboard/metrics";
import { formatTime12h } from "@/lib/validations/batch";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import type { AuditLog, BatchWithSubject, DayOfWeek } from "@/types/database";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Dashboard",
};

const ACTION_LABELS: Record<string, string> = {
  "institute.created": "Institute workspace initialized",
  "institute.updated": "Institute profile updated",
  "student.created": "New student registered",
  "student.updated": "Student profile updated",
  "student.archived": "Student archived",
  "batch.created": "New batch created",
  "batch.updated": "Batch details updated",
  "batch.student_enrolled": "Student assigned to batch",
  "batch.student_removed": "Student removed from batch",
};

const JS_DAY_TO_CODE: DayOfWeek[] = [
  "sun",
  "mon",
  "tue",
  "wed",
  "thu",
  "fri",
  "sat",
];

export default async function DashboardPage() {
  await connection();
  const ctx = await requireAdminWithInstitute();
  const supabase = await createClient();

  const instituteTimeZone = ctx.institute.timezone || "Asia/Kolkata";
  const now = new Date();
  const todayIsoDate = getTodayIsoDateInTimeZone(now, instituteTimeZone);
  const { monthStart, monthEnd } = getCalendarMonthBounds(
    now,
    instituteTimeZone
  );

  const weekdayShort = new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    timeZone: instituteTimeZone,
  })
    .format(now)
    .toLowerCase();

  const todayDayCode: DayOfWeek =
    JS_DAY_TO_CODE.find((d) => weekdayShort.startsWith(d)) ??
    JS_DAY_TO_CODE[now.getDay()];

  const [
    { count: activeStudentCount },
    { count: activeBatchCount },
    { data: todayBatchRows },
    { data: recentLogs },
    { data: monthlyPaymentRows, error: monthlyFeesError },
    { data: todayAttendanceRows, error: attendanceError },
    { data: feeAccountRows, error: feeAccountsError },
    { data: allConfirmedPayments, error: allPaymentsError },
    { data: upcomingTestRows, error: testsError },
  ] = await Promise.all([
    supabase
      .from("students")
      .select("id", { count: "exact", head: true })
      .eq("institute_id", ctx.institute.id)
      .eq("status", "active")
      .is("deleted_at", null),
    supabase
      .from("batches")
      .select("id", { count: "exact", head: true })
      .eq("institute_id", ctx.institute.id)
      .eq("status", "active")
      .is("deleted_at", null),
    supabase
      .from("batches")
      .select("*, subjects ( id, name )")
      .eq("institute_id", ctx.institute.id)
      .eq("status", "active")
      .is("deleted_at", null)
      .contains("days_of_week", [todayDayCode])
      .order("start_time", { ascending: true }),
    supabase
      .from("audit_logs")
      .select("*")
      .eq("institute_id", ctx.institute.id)
      .order("created_at", { ascending: false })
      .limit(6),
    supabase
      .from("payments")
      .select("amount, status, payment_date")
      .eq("institute_id", ctx.institute.id)
      .in("status", ["confirmed", "corrected"])
      .gte("payment_date", monthStart)
      .lte("payment_date", monthEnd),
    supabase
      .from("attendance_records")
      .select("status, attendance_sessions!inner ( attendance_date )")
      .eq("institute_id", ctx.institute.id)
      .eq("attendance_sessions.attendance_date", todayIsoDate),
    supabase
      .from("student_fee_accounts")
      .select("id, final_amount, status")
      .eq("institute_id", ctx.institute.id)
      .neq("status", "cancelled"),
    supabase
      .from("payments")
      .select("fee_account_id, amount, status")
      .eq("institute_id", ctx.institute.id)
      .in("status", ["confirmed", "corrected"]),
    supabase
      .from("tests")
      .select(
        "id, title, subject, test_type, status, exam_date, starts_at, ends_at, total_marks, deleted_at"
      )
      .eq("institute_id", ctx.institute.id)
      .is("deleted_at", null)
      .in("status", ["scheduled", "published"])
      .order("created_at", { ascending: false }),
  ]);

  const totalStudents = activeStudentCount ?? 0;
  const activeBatches = activeBatchCount ?? 0;
  const todaysBatches = (todayBatchRows ?? []) as BatchWithSubject[];
  const logs = (recentLogs ?? []) as AuditLog[];
  const monthlyFeesCollected = monthlyFeesError
    ? 0
    : calculateMonthlyCollectedFees(
        monthlyPaymentRows ?? [],
        monthStart,
        monthEnd
      );
  const { present: presentToday, absent: absentToday } = attendanceError
    ? { present: 0, absent: 0 }
    : countTodayAttendance(todayAttendanceRows ?? []);
  const pendingFeesError = Boolean(feeAccountsError || allPaymentsError);
  const pendingFeesAmount = pendingFeesError
    ? 0
    : calculatePendingFees(feeAccountRows ?? [], allConfirmedPayments ?? []);
  const allActiveTests = upcomingTestRows ?? [];
  const publishedTestRows = allActiveTests.filter((t) => t.status === "published");
  const upcomingTestsCount = testsError
    ? 0
    : countUpcomingTests(publishedTestRows, now, instituteTimeZone);
  const upcomingTestsList = testsError ? [] : allActiveTests.slice(0, 6);

  const kpiCards = [
    {
      label: "Total Active Students",
      value: String(totalStudents),
      helper:
        totalStudents === 0
          ? "Add your first student"
          : `${totalStudents} active in institute`,
      icon: Users,
      tone: "forest" as const,
      href: "/students",
    },
    {
      label: "Present Today",
      value: attendanceError ? "—" : String(presentToday),
      helper: attendanceError
        ? "Unable to load today's attendance"
        : presentToday === 0 && absentToday === 0
        ? "No attendance recorded today"
        : "Marked present today",
      icon: UserCheck,
      tone: "success" as const,
      href: "/admin/attendance",
    },
    {
      label: "Absent Today",
      value: attendanceError ? "—" : String(absentToday),
      helper: attendanceError
        ? "Unable to load today's attendance"
        : presentToday === 0 && absentToday === 0
        ? "No attendance recorded today"
        : "Marked absent today",
      icon: UserX,
      tone: "danger" as const,
      href: "/admin/attendance",
    },
    {
      label: "Active Batches",
      value: String(activeBatches),
      helper:
        activeBatches === 0
          ? "Create your first batch"
          : `${activeBatches} running batch(es)`,
      icon: GraduationCap,
      tone: "sage" as const,
      href: "/batches",
    },
    {
      label: "Fees Collected (Month)",
      value: monthlyFeesError ? "—" : formatINR(monthlyFeesCollected),
      helper: monthlyFeesError
        ? "Unable to load monthly collections"
        : monthlyFeesCollected === 0
        ? "No collections recorded this month"
        : "Collected this month",
      icon: IndianRupee,
      tone: (monthlyFeesError ? "danger" : "forest") as "danger" | "forest",
      href: "/admin/fees",
    },
    {
      label: "Pending Fees",
      value: pendingFeesError ? "—" : formatINR(pendingFeesAmount),
      helper: pendingFeesError
        ? "Unable to load pending fees"
        : pendingFeesAmount === 0
        ? "All assigned fees settled"
        : "Outstanding across active accounts",
      icon: Clock,
      tone: (pendingFeesError ? "danger" : "gold") as "danger" | "gold",
      href: "/admin/fees",
    },
    {
      label: "Upcoming Tests",
      value: testsError ? "—" : String(upcomingTestsCount),
      helper: testsError
        ? "Unable to load upcoming tests"
        : upcomingTestsCount === 0
        ? "No upcoming tests scheduled"
        : "Published for today or later",
      icon: FileSpreadsheet,
      tone: (testsError ? "danger" : "sage") as "danger" | "sage",
      href: "/admin/tests",
    },
  ];

  const toneClasses = {
    forest: "bg-forest-soft text-forest",
    sage: "bg-sage-soft text-sage",
    gold: "bg-gold-soft text-gold",
    success: "bg-success-soft text-success",
    danger: "bg-danger-soft text-danger",
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Welcome, ${ctx.profile.full_name || "Admin"}`}
        description={`${ctx.institute.name} • Academic Year ${ctx.institute.academic_year}`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/students/new"
              className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg text-sm font-medium bg-forest text-white hover:bg-forest-hover transition-colors"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Add Student</span>
            </Link>
            <Link
              href="/batches/new"
              className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg text-sm font-medium bg-surface border border-border-strong text-foreground hover:bg-surface-muted transition-colors"
            >
              <Plus className="h-4 w-4 text-forest" aria-hidden="true" />
              <span>Create Batch</span>
            </Link>
          </div>
        }
      />

      {/* KPI Grid */}
      <section aria-label="Key metrics">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {kpiCards.map((kpi) => {
            const Icon = kpi.icon;
            const inner = (
              <Card className={kpi.href ? "hover:border-sage-border transition-colors" : ""}>
                <CardContent className="p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1">
                      <p className="text-xs font-medium text-foreground-muted">
                        {kpi.label}
                      </p>
                      <p className="text-2xl font-bold text-foreground tabular-nums tracking-tight">
                        {kpi.value}
                      </p>
                    </div>
                    <div
                      className={`h-9 w-9 rounded-lg flex items-center justify-center shrink-0 ${toneClasses[kpi.tone]}`}
                    >
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </div>
                  </div>
                  <p className="text-[11px] text-foreground-muted mt-3">
                    {kpi.helper}
                  </p>
                </CardContent>
              </Card>
            );

            return kpi.href ? (
              <Link key={kpi.label} href={kpi.href} className="block">
                {inner}
              </Link>
            ) : (
              <div key={kpi.label}>{inner}</div>
            );
          })}
        </div>
      </section>

      {/* Main Operational Panels */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Column: Schedule & Tests */}
        <div className="lg:col-span-7 space-y-6">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-2">
              <div>
                <CardTitle>Today&apos;s Batches</CardTitle>
                <CardDescription>
                  Active batches scheduled for today ({ctx.institute.timezone})
                </CardDescription>
              </div>
              <Badge variant="sage">Daily View</Badge>
            </CardHeader>
            <CardContent>
              {todaysBatches.length === 0 ? (
                <EmptyState
                  icon={CalendarDays}
                  title="No classes scheduled for today"
                  description="Create batches with weekly class days to see today's coaching schedule here."
                  actionLabel="Manage Batches"
                  actionHref="/batches"
                />
              ) : (
                <div className="divide-y divide-border">
                  {todaysBatches.map((batch) => (
                    <Link
                      key={batch.id}
                      href={`/batches/${batch.id}`}
                      className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3 hover:bg-surface-muted/40 rounded-md px-2 -mx-2 transition-colors"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-foreground truncate">
                          {batch.name}
                        </p>
                        <p className="text-xs text-foreground-muted">
                          {batch.subjects?.name ?? "Subject"} • {batch.class_grade}
                          {batch.room ? ` • Room ${batch.room}` : ""}
                        </p>
                      </div>
                      <span className="text-xs font-medium text-forest shrink-0 tabular-nums">
                        {formatTime12h(batch.start_time)} –{" "}
                        {formatTime12h(batch.end_time)}
                      </span>
                    </Link>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-2">
              <div>
                <CardTitle>Upcoming Tests</CardTitle>
                <CardDescription>
                  Scheduled and published assessments for your institute
                </CardDescription>
              </div>
              <Link
                href="/admin/tests"
                className="text-xs font-semibold text-forest hover:underline shrink-0"
              >
                View all
              </Link>
            </CardHeader>
            <CardContent>
              {testsError ? (
                <p className="text-sm text-danger">
                  Unable to load scheduled tests right now.
                </p>
              ) : upcomingTestsList.length === 0 ? (
                <EmptyState
                  icon={FileSpreadsheet}
                  title="No upcoming tests scheduled"
                  description="Create tests, enter student marks, and publish results to students from Tests & Results."
                  actionLabel="Manage Tests"
                  actionHref="/admin/tests"
                />
              ) : (
                <div className="divide-y divide-border">
                  {upcomingTestsList.map((t) => {
                    const displayDate = t.exam_date || t.starts_at;
                    return (
                      <Link
                        key={t.id}
                        href={`/admin/tests/${t.id}`}
                        className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3 hover:bg-surface-muted/40 rounded-md px-2 -mx-2 transition-colors"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-foreground truncate">
                            {t.title}
                          </p>
                          <p className="text-xs text-foreground-muted mt-0.5 truncate">
                            {t.subject} •{" "}
                            {t.test_type === "online_mcq"
                              ? "Online MCQ"
                              : "Offline Exam"}{" "}
                            • {Number(t.total_marks)} marks
                            {displayDate ? ` • ${formatDateIST(displayDate)}` : ""}
                          </p>
                        </div>
                        <Badge
                          variant={t.status === "published" ? "success" : "sage"}
                          className="shrink-0 capitalize"
                        >
                          {t.status}
                        </Badge>
                      </Link>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Right Column: Quick Actions & Activity */}
        <div className="lg:col-span-5 space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Quick Actions</CardTitle>
              <CardDescription>
                High-frequency daily coaching tasks
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2.5">
              <Link
                href="/admin/attendance/mark"
                className="w-full inline-flex items-center justify-between px-3.5 py-2.5 rounded-lg border border-border-strong bg-surface hover:bg-surface-muted text-xs font-medium text-foreground transition-colors"
              >
                <span>Mark Attendance</span>
                <ArrowUpRight className="h-4 w-4 text-forest" aria-hidden="true" />
              </Link>
              <Link
                href="/admin/fees/payments"
                className="w-full inline-flex items-center justify-between px-3.5 py-2.5 rounded-lg border border-border-strong bg-surface hover:bg-surface-muted text-xs font-medium text-foreground transition-colors"
              >
                <span>Record Payment</span>
                <ArrowUpRight className="h-4 w-4 text-forest" aria-hidden="true" />
              </Link>
              <Link
                href="/students/new"
                className="w-full inline-flex items-center justify-between px-3.5 py-2.5 rounded-lg border border-border-strong bg-surface hover:bg-surface-muted text-xs font-medium text-foreground transition-colors"
              >
                <span>Add Student</span>
                <ArrowUpRight className="h-4 w-4 text-forest" aria-hidden="true" />
              </Link>
              <Link
                href="/admin/tests/new"
                className="w-full inline-flex items-center justify-between px-3.5 py-2.5 rounded-lg border border-border-strong bg-surface hover:bg-surface-muted text-xs font-medium text-foreground transition-colors"
              >
                <span>Create Test</span>
                <ArrowUpRight className="h-4 w-4 text-forest" aria-hidden="true" />
              </Link>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Recent Activities</CardTitle>
              <CardDescription>
                Verified audit trail for your institute
              </CardDescription>
            </CardHeader>
            <CardContent>
              {logs.length === 0 ? (
                <EmptyState
                  icon={Activity}
                  title="No recent activity yet"
                  description="Important actions across students, batches, and settings will be logged here."
                />
              ) : (
                <ul className="divide-y divide-border">
                  {logs.map((log) => (
                    <li key={log.id} className="py-2.5 first:pt-0 last:pb-0">
                      <p className="text-xs font-medium text-foreground">
                        {ACTION_LABELS[log.action] ?? log.action}
                      </p>
                      <p className="text-[11px] text-foreground-muted mt-0.5">
                        {formatDateTimeIST(log.created_at)}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
