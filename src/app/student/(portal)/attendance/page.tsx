import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowLeft,
  ClipboardCheck,
  CheckCircle2,
  XCircle,
  Percent,
} from "lucide-react";
import { getStudentPortalData } from "@/lib/student/portal-data";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";

export const instant = false;

export const metadata: Metadata = {
  title: "Attendance",
};

interface StudentAttendancePageProps {
  searchParams: Promise<{
    batchId?: string;
    date?: string;
  }>;
}

export default async function StudentAttendancePage({
  searchParams,
}: StudentAttendancePageProps) {
  const data = await getStudentPortalData();
  const supabase = await createClient();
  const params = await searchParams;

  const batchFilter = (params.batchId ?? "").trim();
  const dateFilter = (params.date ?? "").trim();

  type RawAttRow = {
    id: string;
    status: "present" | "absent";
    attendance_sessions:
      | {
          id: string;
          batch_id: string;
          attendance_date: string;
          batches:
            | { id: string; name: string; subjects: { name: string } | { name: string }[] | null }
            | { id: string; name: string; subjects: { name: string } | { name: string }[] | null }[]
            | null;
        }
      | {
          id: string;
          batch_id: string;
          attendance_date: string;
          batches:
            | { id: string; name: string; subjects: { name: string } | { name: string }[] | null }
            | { id: string; name: string; subjects: { name: string } | { name: string }[] | null }[]
            | null;
        }[]
      | null;
  };

  let allRecords: {
    id: string;
    batchId: string;
    batchName: string;
    subjectName: string;
    date: string;
    status: "present" | "absent";
  }[] = [];

  if (data.student) {
    const { data: rows } = await supabase
      .from("attendance_records")
      .select(
        `
        id,
        status,
        attendance_sessions!inner (
          id,
          batch_id,
          attendance_date,
          batches!inner (
            id,
            name,
            subjects ( name )
          )
        )
      `
      )
      .eq("student_id", data.student.id)
      .eq("institute_id", data.institute.id);

    allRecords = ((rows ?? []) as RawAttRow[])
      .map((r) => {
        const sess = Array.isArray(r.attendance_sessions)
          ? r.attendance_sessions[0]
          : r.attendance_sessions;
        if (!sess) return null;
        const batch = Array.isArray(sess.batches)
          ? sess.batches[0]
          : sess.batches;
        const subj = batch
          ? Array.isArray(batch.subjects)
            ? batch.subjects[0]
            : batch.subjects
          : null;
        return {
          id: r.id,
          batchId: sess.batch_id,
          batchName: batch?.name ?? "Batch",
          subjectName: subj?.name ?? "Subject",
          date: sess.attendance_date,
          status: r.status,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null)
      .sort((a, b) => b.date.localeCompare(a.date));
  }

  const totalClasses = allRecords.length;
  const presentCount = allRecords.filter((r) => r.status === "present").length;
  const absentCount = totalClasses - presentCount;
  const overallPct =
    totalClasses > 0 ? Math.round((presentCount / totalClasses) * 100) : null;

  // Batch-wise breakdown
  const batchStatsMap = new Map<
    string,
    { batchName: string; subjectName: string; present: number; total: number }
  >();
  for (const r of allRecords) {
    const cur = batchStatsMap.get(r.batchId) ?? {
      batchName: r.batchName,
      subjectName: r.subjectName,
      present: 0,
      total: 0,
    };
    cur.total += 1;
    if (r.status === "present") cur.present += 1;
    batchStatsMap.set(r.batchId, cur);
  }

  const filteredRecords = allRecords.filter((r) => {
    if (batchFilter && r.batchId !== batchFilter) return false;
    if (dateFilter && r.date !== dateFilter) return false;
    return true;
  });

  const hasFilters = Boolean(batchFilter || dateFilter);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Attendance"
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

      {/* Overall Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-foreground-muted">Total Classes</p>
            <p className="text-2xl font-bold text-foreground tabular-nums mt-1">
              {totalClasses}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-success font-medium flex items-center gap-1">
              <CheckCircle2 className="h-3.5 w-3.5" /> Present
            </p>
            <p className="text-2xl font-bold text-success tabular-nums mt-1">
              {presentCount}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-danger font-medium flex items-center gap-1">
              <XCircle className="h-3.5 w-3.5" /> Absent
            </p>
            <p className="text-2xl font-bold text-danger tabular-nums mt-1">
              {absentCount}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-foreground-muted flex items-center gap-1">
              <Percent className="h-3.5 w-3.5 text-forest" /> Overall
            </p>
            <p className="text-2xl font-bold text-foreground tabular-nums mt-1">
              {overallPct !== null ? `${overallPct}%` : "Not available yet"}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Batch-wise Attendance */}
      {batchStatsMap.size > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Batch-wise Attendance</CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {Array.from(batchStatsMap.entries()).map(([bId, stat]) => {
              const pct = Math.round((stat.present / stat.total) * 100);
              return (
                <div
                  key={bId}
                  className="p-3.5 rounded-lg border border-border bg-surface-muted/30 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-foreground truncate">
                      {stat.batchName}
                    </p>
                    <p className="text-xs text-foreground-muted">
                      {stat.subjectName} • {stat.present} / {stat.total} present
                    </p>
                  </div>
                  <Badge variant="forest" className="tabular-nums shrink-0">
                    {pct}%
                  </Badge>
                </div>
              );
            })}
          </CardContent>
        </Card>
      )}

      {/* Filters & History */}
      <Card>
        <CardHeader>
          <CardTitle>Attendance History</CardTitle>
          <CardDescription>
            Filter your recorded class attendance by batch or date
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <form
            method="GET"
            action="/student/attendance"
            className="grid grid-cols-1 sm:grid-cols-12 gap-3"
          >
            <div className="sm:col-span-5">
              <select
                name="batchId"
                defaultValue={batchFilter}
                aria-label="Filter by batch"
                className="w-full h-10 px-3 rounded-lg bg-surface text-sm text-foreground border border-border-strong focus:outline-none focus:ring-2 focus:ring-forest/20 focus:border-forest"
              >
                <option value="">All Batches</option>
                {data.enrolledBatches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-5">
              <input
                type="date"
                name="date"
                defaultValue={dateFilter}
                aria-label="Filter by date"
                className="w-full h-10 px-3 rounded-lg bg-surface text-sm text-foreground border border-border-strong focus:outline-none focus:ring-2 focus:ring-forest/20 focus:border-forest"
              />
            </div>
            <div className="sm:col-span-2">
              <button
                type="submit"
                className="w-full h-10 px-3 rounded-lg bg-forest text-white text-sm font-medium hover:bg-forest-hover transition-colors cursor-pointer"
              >
                Filter
              </button>
            </div>
          </form>

          {hasFilters && (
            <div className="flex items-center justify-between text-xs text-foreground-muted">
              <span>Showing {filteredRecords.length} record(s)</span>
              <Link
                href="/student/attendance"
                className="font-medium text-forest hover:underline"
              >
                Clear filters
              </Link>
            </div>
          )}

          {filteredRecords.length === 0 ? (
            <EmptyState
              icon={ClipboardCheck}
              title={
                hasFilters
                  ? "No matching attendance records"
                  : "No attendance recorded yet"
              }
              description={
                hasFilters
                  ? "Try clearing your batch or date filter."
                  : "Your daily attendance history will appear here once your teachers mark attendance."
              }
            />
          ) : (
            <div className="divide-y divide-border border border-border rounded-lg">
              {filteredRecords.map((rec) => (
                <div
                  key={rec.id}
                  className="p-3.5 flex items-center justify-between gap-3"
                >
                  <div>
                    <p className="text-sm font-semibold text-foreground">
                      {rec.batchName}
                    </p>
                    <p className="text-xs text-foreground-muted">
                      {rec.subjectName} •{" "}
                      {new Date(rec.date).toLocaleDateString("en-IN", {
                        dateStyle: "medium",
                      })}
                    </p>
                  </div>
                  <Badge
                    variant={rec.status === "present" ? "success" : "danger"}
                  >
                    {rec.status === "present" ? "Present" : "Absent"}
                  </Badge>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
