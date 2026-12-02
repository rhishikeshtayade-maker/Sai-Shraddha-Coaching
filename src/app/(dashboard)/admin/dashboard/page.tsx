import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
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
import { formatTime12h } from "@/lib/validations/batch";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import type { AuditLog, BatchWithSubject, DayOfWeek } from "@/types/database";

export const instant = false;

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

  const weekdayShort = new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    timeZone: ctx.institute.timezone || "Asia/Kolkata",
  })
    .format(new Date())
    .toLowerCase();

  const todayDayCode: DayOfWeek =
    JS_DAY_TO_CODE.find((d) => weekdayShort.startsWith(d)) ??
    JS_DAY_TO_CODE[new Date().getDay()];

  const [
    { count: activeStudentCount },
    { count: activeBatchCount },
    { data: todayBatchRows },
    { data: recentLogs },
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
  ]);

  const totalStudents = activeStudentCount ?? 0;
  const activeBatches = activeBatchCount ?? 0;
  const todaysBatches = (todayBatchRows ?? []) as BatchWithSubject[];
  const logs = (recentLogs ?? []) as AuditLog[];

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
      value: "0",
      helper: "Attendance unlocks in Phase 3",
      icon: UserCheck,
      tone: "success" as const,
    },
    {
      label: "Absent Today",
      value: "0",
      helper: "Attendance unlocks in Phase 3",
      icon: UserX,
      tone: "danger" as const,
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
      value: "₹0",
      helper: "Fees module unlocks in Phase 5",
      icon: IndianRupee,
      tone: "forest" as const,
    },
    {
      label: "Pending Fees",
      value: "₹0",
      helper: "Fees module unlocks in Phase 5",
      icon: Clock,
      tone: "gold" as const,
    },
    {
      label: "Upcoming Tests",
      value: "0",
      helper: "Tests module unlocks in Phase 4",
      icon: FileSpreadsheet,
      tone: "sage" as const,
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
                  Scheduled assessments and result publishing queue
                </CardDescription>
              </div>
              <Badge variant="gold">Assessments</Badge>
            </CardHeader>
            <CardContent>
              <EmptyState
                icon={FileSpreadsheet}
                title="No upcoming tests scheduled"
                description="Create tests, enter student marks, and publish results to parents once the Test Management module is enabled."
                secondaryNote="Test Management unlocks in Phase 4"
              />
            </CardContent>
          </Card>
        </div>

        {/* Right Column: Quick Actions & Activity */}
        <div className="lg:col-span-5 space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Quick Actions</CardTitle>
              <CardDescription>
                Common student and batch operations
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2.5">
              <Link
                href="/students/new"
                className="w-full inline-flex items-center justify-between px-3.5 py-2.5 rounded-lg border border-border-strong bg-surface hover:bg-surface-muted text-xs font-medium text-foreground transition-colors"
              >
                <span>Register a new student</span>
                <ArrowUpRight className="h-4 w-4 text-forest" aria-hidden="true" />
              </Link>
              <Link
                href="/batches/new"
                className="w-full inline-flex items-center justify-between px-3.5 py-2.5 rounded-lg border border-border-strong bg-surface hover:bg-surface-muted text-xs font-medium text-foreground transition-colors"
              >
                <span>Create a new coaching batch</span>
                <ArrowUpRight className="h-4 w-4 text-forest" aria-hidden="true" />
              </Link>
              <Link
                href="/students"
                className="w-full inline-flex items-center justify-between px-3.5 py-2.5 rounded-lg border border-border-strong bg-surface hover:bg-surface-muted text-xs font-medium text-foreground transition-colors"
              >
                <span>Browse student directory</span>
                <ArrowUpRight className="h-4 w-4 text-forest" aria-hidden="true" />
              </Link>
              <Link
                href="/settings/institute"
                className="w-full inline-flex items-center justify-between px-3.5 py-2.5 rounded-lg border border-border-strong bg-surface hover:bg-surface-muted text-xs font-medium text-foreground transition-colors"
              >
                <span>Review institute profile</span>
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
                        {new Date(log.created_at).toLocaleString("en-IN", {
                          dateStyle: "medium",
                          timeStyle: "short",
                        })}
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
