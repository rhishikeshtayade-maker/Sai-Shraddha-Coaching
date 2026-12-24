import type { Metadata } from "next";
import Link from "next/link";
import {
  ClipboardCheck,
  CheckCircle2,
  XCircle,
  ArrowRight,
  Percent,
} from "lucide-react";
import { requireAdminWithInstitute } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { formatClassLabel } from "@/lib/validations/class";
import { formatDateIST, IST_TIMEZONE } from "@/lib/date-format";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Attendance",
};

interface AdminAttendancePageProps {
  searchParams: Promise<{
    date?: string;
    classId?: string;
    batchId?: string;
    teacherId?: string;
    status?: string;
  }>;
}

export default async function AdminAttendancePage({
  searchParams,
}: AdminAttendancePageProps) {
  const ctx = await requireAdminWithInstitute();
  const supabase = await createClient();
  const params = await searchParams;

  const dateFilter = (params.date ?? "").trim();
  const classFilter = (params.classId ?? "").trim();
  const batchFilter = (params.batchId ?? "").trim();
  const teacherFilter = (params.teacherId ?? "").trim();
  const statusFilter = (params.status ?? "all").trim();

  const [
    { data: classRows },
    { data: batchRows },
    { data: teacherRows },
    { data: sessionRows },
    { data: recordRows },
  ] = await Promise.all([
    supabase
      .from("classes")
      .select("id, name, board, section")
      .eq("institute_id", ctx.institute.id)
      .is("deleted_at", null)
      .order("name", { ascending: true }),
    supabase
      .from("batches")
      .select("id, name, class_id, class_grade")
      .eq("institute_id", ctx.institute.id)
      .is("deleted_at", null)
      .order("name", { ascending: true }),
    supabase
      .from("profiles")
      .select("id, full_name, email, role")
      .eq("institute_id", ctx.institute.id)
      .in("role", ["admin", "tutor"])
      .order("full_name", { ascending: true }),
    supabase
      .from("attendance_sessions")
      .select("id, batch_id, attendance_date, marked_by, status, submitted_at")
      .eq("institute_id", ctx.institute.id)
      .order("attendance_date", { ascending: false })
      .order("submitted_at", { ascending: false }),
    supabase
      .from("attendance_records")
      .select("attendance_session_id, status")
      .eq("institute_id", ctx.institute.id),
  ]);

  const batchMap = new Map((batchRows ?? []).map((b) => [b.id, b]));
  const classMap = new Map((classRows ?? []).map((c) => [c.id, c]));
  const teacherMap = new Map((teacherRows ?? []).map((t) => [t.id, t]));

  const recCountsBySession = new Map<
    string,
    { present: number; absent: number }
  >();
  for (const r of recordRows ?? []) {
    const cur = recCountsBySession.get(r.attendance_session_id) ?? {
      present: 0,
      absent: 0,
    };
    if (r.status === "present") cur.present += 1;
    else cur.absent += 1;
    recCountsBySession.set(r.attendance_session_id, cur);
  }

  const filteredSessions = (sessionRows ?? []).filter((s) => {
    if (dateFilter && s.attendance_date !== dateFilter) return false;
    if (batchFilter && s.batch_id !== batchFilter) return false;
    if (teacherFilter && s.marked_by !== teacherFilter) return false;

    const batch = batchMap.get(s.batch_id);
    if (classFilter && batch?.class_id !== classFilter) return false;

    if (statusFilter === "present" || statusFilter === "absent") {
      const counts = recCountsBySession.get(s.id);
      if (!counts) return false;
      if (statusFilter === "present" && counts.present === 0) return false;
      if (statusFilter === "absent" && counts.absent === 0) return false;
    }
    return true;
  });

  let totalPresent = 0;
  let totalAbsent = 0;

  for (const s of filteredSessions) {
    const rc = recCountsBySession.get(s.id);
    if (rc) {
      totalPresent += rc.present;
      totalAbsent += rc.absent;
    }
  }

  const totalMarked = totalPresent + totalAbsent;
  const attendancePct =
    totalMarked > 0 ? Math.round((totalPresent / totalMarked) * 100) : 0;

  const hasFilters = Boolean(
    dateFilter ||
      classFilter ||
      batchFilter ||
      teacherFilter ||
      statusFilter !== "all"
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Attendance"
        description="Review batch attendance sessions, attendance percentages, and audited corrections."
        actions={
          <Link
            href="/admin/attendance/mark"
            className="inline-flex items-center justify-center gap-2 h-10 px-4 rounded-lg bg-forest text-white text-sm font-medium hover:bg-forest-hover transition-colors shadow-xs w-full sm:w-auto"
          >
            <ClipboardCheck className="h-4 w-4" aria-hidden="true" />
            <span>Mark Attendance</span>
          </Link>
        }
      />

      {/* Summary KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-foreground-muted">Sessions</p>
            <p className="text-2xl font-bold text-foreground tabular-nums mt-1">
              {filteredSessions.length}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-success font-medium flex items-center gap-1">
              <CheckCircle2 className="h-3.5 w-3.5" /> Present
            </p>
            <p className="text-2xl font-bold text-success tabular-nums mt-1">
              {totalPresent}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-danger font-medium flex items-center gap-1">
              <XCircle className="h-3.5 w-3.5" /> Absent
            </p>
            <p className="text-2xl font-bold text-danger tabular-nums mt-1">
              {totalAbsent}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-foreground-muted flex items-center gap-1">
              <Percent className="h-3.5 w-3.5 text-forest" /> Attendance %
            </p>
            <p className="text-2xl font-bold text-foreground tabular-nums mt-1">
              {totalMarked > 0 ? `${attendancePct}%` : "—"}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Filters */}
      <Card>
        <CardContent className="p-4">
          <form
            method="GET"
            action="/admin/attendance"
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3"
          >
            <div className="lg:col-span-2">
              <input
                type="date"
                name="date"
                defaultValue={dateFilter}
                aria-label="Filter by date"
                className="w-full h-10 px-3 rounded-lg bg-surface text-sm text-foreground border border-border-strong focus:outline-none focus:ring-2 focus:ring-forest/20 focus:border-forest"
              />
            </div>

            <div className="lg:col-span-2">
              <select
                name="classId"
                defaultValue={classFilter}
                aria-label="Filter by class"
                className="w-full h-10 px-3 rounded-lg bg-surface text-sm text-foreground border border-border-strong focus:outline-none focus:ring-2 focus:ring-forest/20 focus:border-forest"
              >
                <option value="">All Classes</option>
                {(classRows ?? []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {formatClassLabel(c)}
                  </option>
                ))}
              </select>
            </div>

            <div className="lg:col-span-3">
              <select
                name="batchId"
                defaultValue={batchFilter}
                aria-label="Filter by batch"
                className="w-full h-10 px-3 rounded-lg bg-surface text-sm text-foreground border border-border-strong focus:outline-none focus:ring-2 focus:ring-forest/20 focus:border-forest"
              >
                <option value="">All Batches</option>
                {(batchRows ?? []).map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="lg:col-span-2">
              <select
                name="teacherId"
                defaultValue={teacherFilter}
                aria-label="Filter by marked by teacher"
                className="w-full h-10 px-3 rounded-lg bg-surface text-sm text-foreground border border-border-strong focus:outline-none focus:ring-2 focus:ring-forest/20 focus:border-forest"
              >
                <option value="">All Teachers</option>
                {(teacherRows ?? []).map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.full_name || t.email}
                  </option>
                ))}
              </select>
            </div>

            <div className="lg:col-span-2">
              <select
                name="status"
                defaultValue={statusFilter}
                aria-label="Filter by attendance status"
                className="w-full h-10 px-3 rounded-lg bg-surface text-sm text-foreground border border-border-strong focus:outline-none focus:ring-2 focus:ring-forest/20 focus:border-forest"
              >
                <option value="all">All Records</option>
                <option value="present">Has Present</option>
                <option value="absent">Has Absent</option>
              </select>
            </div>

            <div className="lg:col-span-1">
              <button
                type="submit"
                className="w-full h-10 px-3 rounded-lg bg-forest text-white text-sm font-medium hover:bg-forest-hover transition-colors cursor-pointer"
              >
                Filter
              </button>
            </div>
          </form>

          {hasFilters && (
            <div className="mt-3 flex items-center justify-between text-xs text-foreground-muted">
              <span>Showing {filteredSessions.length} session(s)</span>
              <Link
                href="/admin/attendance"
                className="font-medium text-forest hover:underline"
              >
                Clear filters
              </Link>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Sessions List */}
      {filteredSessions.length === 0 ? (
        <Card>
          <CardContent className="p-6">
            <EmptyState
              icon={ClipboardCheck}
              title="No attendance sessions recorded yet"
              description="When teachers or admins submit attendance for a batch, the session summary and records will appear here."
            />
          </CardContent>
        </Card>
      ) : (
        <Card className="overflow-hidden">
          {/* Mobile Card View */}
          <div className="md:hidden divide-y divide-border">
            {filteredSessions.map((s) => {
              const batch = batchMap.get(s.batch_id);
              const cls = batch?.class_id ? classMap.get(batch.class_id) : null;
              const teacher = s.marked_by ? teacherMap.get(s.marked_by) : null;
              const rc = recCountsBySession.get(s.id) ?? {
                present: 0,
                absent: 0,
              };
              const sessionTotal = rc.present + rc.absent;
              const sessionPct =
                sessionTotal > 0
                  ? Math.round((rc.present / sessionTotal) * 100)
                  : 0;
              return (
                <div key={s.id} className="p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-foreground truncate">
                        {batch?.name ?? "Batch"}
                      </p>
                      <p className="text-xs text-foreground-muted">
                        {cls
                          ? formatClassLabel(cls)
                          : batch?.class_grade ?? "—"}
                      </p>
                    </div>
                    <span className="text-xs font-semibold text-foreground tabular-nums shrink-0">
                      {sessionTotal > 0 ? `${sessionPct}%` : "—"}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-xs text-foreground-muted">
                    <span className="font-medium text-foreground tabular-nums">
                      {formatDateIST(s.attendance_date)}
                    </span>
                    <span>•</span>
                    <span>
                      {new Intl.DateTimeFormat("en-IN", {
                        timeStyle: "short",
                        timeZone: IST_TIMEZONE,
                      }).format(new Date(s.submitted_at))}
                    </span>
                    {teacher && (
                      <>
                        <span>•</span>
                        <span className="truncate">
                          {teacher.full_name || teacher.email}
                        </span>
                      </>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1">
                    <div className="flex items-center gap-1.5">
                      <Badge variant="success">{rc.present} P</Badge>
                      <Badge variant="danger">{rc.absent} A</Badge>
                    </div>
                    <Link
                      href={`/admin/attendance/${s.id}`}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-forest hover:underline"
                    >
                      <span>Manage</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Desktop Table View */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-border bg-surface-muted/60 text-[11px] font-semibold uppercase tracking-wider text-foreground-muted">
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4">Batch &amp; Class</th>
                  <th className="py-3 px-4">Marked By</th>
                  <th className="py-3 px-4">Attendance</th>
                  <th className="py-3 px-4">Rate</th>
                  <th className="py-3 px-4 text-right">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border text-sm">
                {filteredSessions.map((s) => {
                  const batch = batchMap.get(s.batch_id);
                  const cls = batch?.class_id ? classMap.get(batch.class_id) : null;
                  const teacher = s.marked_by ? teacherMap.get(s.marked_by) : null;
                  const rc = recCountsBySession.get(s.id) ?? {
                    present: 0,
                    absent: 0,
                  };
                  const sessionTotal = rc.present + rc.absent;
                  const sessionPct =
                    sessionTotal > 0
                      ? Math.round((rc.present / sessionTotal) * 100)
                      : 0;
                  return (
                    <tr key={s.id} className="hover:bg-surface-muted/40">
                      <td className="py-3 px-4">
                        <p className="font-medium text-foreground tabular-nums">
                          {formatDateIST(s.attendance_date)}
                        </p>
                        <p className="text-[11px] text-foreground-muted">
                          {new Intl.DateTimeFormat("en-IN", {
                            timeStyle: "short",
                            timeZone: IST_TIMEZONE,
                          }).format(new Date(s.submitted_at))}
                        </p>
                      </td>
                      <td className="py-3 px-4">
                        <p className="font-semibold text-foreground">
                          {batch?.name ?? "Batch"}
                        </p>
                        <p className="text-xs text-foreground-muted">
                          {cls
                            ? formatClassLabel(cls)
                            : batch?.class_grade ?? "—"}
                        </p>
                      </td>
                      <td className="py-3 px-4 text-xs text-foreground-secondary">
                        {teacher?.full_name || teacher?.email || "—"}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-1.5">
                          <Badge variant="success">{rc.present} P</Badge>
                          <Badge variant="danger">{rc.absent} A</Badge>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs font-semibold text-foreground tabular-nums">
                        {sessionTotal > 0 ? `${sessionPct}%` : "—"}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <Link
                          href={`/admin/attendance/${s.id}`}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-forest hover:underline"
                        >
                          <span>Manage</span>
                          <ArrowRight className="h-3.5 w-3.5" />
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
