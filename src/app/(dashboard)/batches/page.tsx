import type { Metadata } from "next";
import Link from "next/link";
import { Plus, Search, GraduationCap, Clock, MapPin } from "lucide-react";
import { requireAdminWithInstitute } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { DAY_LABELS, formatTime12h } from "@/lib/validations/batch";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { DeleteBatchButton } from "@/components/batches/delete-batch-button";
import type { BatchWithSubject } from "@/types/database";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Batches",
};

interface BatchesPageProps {
  searchParams: Promise<{
    q?: string;
    class?: string;
    status?: string;
    deleted?: string;
    preservedAttendance?: string;
  }>;
}

export default async function BatchesPage({ searchParams }: BatchesPageProps) {
  const ctx = await requireAdminWithInstitute();
  const supabase = await createClient();
  const params = await searchParams;

  const q = (params.q ?? "").trim();
  const classFilter = (params.class ?? "").trim();
  const statusFilter = (params.status ?? "all").trim();
  const deletedBatchName = (params.deleted ?? "").trim();
  const preservedAttendance = Number(params.preservedAttendance ?? "0");

  const [{ data: batchRows }, { data: enrollmentRows }, { data: attendanceRows }] =
    await Promise.all([
      supabase
        .from("batches")
        .select("*, subjects ( id, name )")
        .eq("institute_id", ctx.institute.id)
        .is("deleted_at", null)
        .order("created_at", { ascending: false }),
      supabase
        .from("batch_students")
        .select("batch_id")
        .eq("institute_id", ctx.institute.id)
        .eq("status", "active"),
      supabase
        .from("attendance_sessions")
        .select("batch_id")
        .eq("institute_id", ctx.institute.id),
    ]);

  const countByBatch = new Map<string, number>();
  for (const row of enrollmentRows ?? []) {
    countByBatch.set(row.batch_id, (countByBatch.get(row.batch_id) ?? 0) + 1);
  }

  const attendanceCountByBatch = new Map<string, number>();
  for (const row of attendanceRows ?? []) {
    attendanceCountByBatch.set(
      row.batch_id,
      (attendanceCountByBatch.get(row.batch_id) ?? 0) + 1
    );
  }

  const allBatches = (batchRows ?? []) as BatchWithSubject[];
  const distinctClasses = Array.from(
    new Set(allBatches.map((b) => b.class_grade).filter(Boolean))
  ).sort();

  const filteredBatches = allBatches.filter((batch) => {
    if (statusFilter === "active" || statusFilter === "inactive") {
      if (batch.status !== statusFilter) return false;
    }
    if (classFilter && batch.class_grade !== classFilter) {
      return false;
    }
    if (q) {
      const needle = q.toLowerCase();
      const subjectName = batch.subjects?.name?.toLowerCase() ?? "";
      const matches =
        batch.name.toLowerCase().includes(needle) ||
        batch.class_grade.toLowerCase().includes(needle) ||
        subjectName.includes(needle) ||
        (batch.room?.toLowerCase().includes(needle) ?? false);
      if (!matches) return false;
    }
    return true;
  });

  const hasFilters = Boolean(q || classFilter || statusFilter !== "all");

  return (
    <div className="space-y-6">
      <PageHeader
        title="Batches"
        description={`Organize classes, subjects, schedules, and student capacities (${allBatches.length} total)`}
        actions={
          <Link
            href="/batches/new"
            className="inline-flex items-center gap-2 h-9 px-4 rounded-lg text-sm font-medium bg-forest text-white hover:bg-forest-hover transition-colors"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Create Batch</span>
          </Link>
        }
      />

      {/* Search & Filters */}
      {deletedBatchName && (
        <div
          role="status"
          className="rounded-lg border border-success/30 bg-success-soft px-4 py-3 text-sm text-success"
        >
          Batch <span className="font-semibold">{deletedBatchName}</span> has
          been deleted.
          {preservedAttendance > 0
            ? ` ${preservedAttendance} historical attendance session(s) and all student/financial records were preserved.`
            : " Student profiles, class memberships, and financial records remain intact."}
        </div>
      )}
      <Card>
        <CardContent className="p-4">
          <form
            method="GET"
            action="/batches"
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3"
          >
            <div className="lg:col-span-5 relative">
              <Search
                className="h-4 w-4 text-foreground-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                name="q"
                defaultValue={q}
                placeholder="Search batch name, subject, class, or room..."
                aria-label="Search batches"
                className="w-full h-10 pl-9 pr-3 rounded-lg bg-surface text-sm text-foreground placeholder:text-foreground-muted border border-border-strong focus:outline-none focus:ring-2 focus:ring-forest/20 focus:border-forest"
              />
            </div>

            <div className="lg:col-span-3">
              <select
                name="class"
                defaultValue={classFilter}
                aria-label="Filter by class"
                className="w-full h-10 px-3 rounded-lg bg-surface text-sm text-foreground border border-border-strong focus:outline-none focus:ring-2 focus:ring-forest/20 focus:border-forest"
              >
                <option value="">All Classes</option>
                {distinctClasses.map((cls) => (
                  <option key={cls} value={cls}>
                    {cls}
                  </option>
                ))}
              </select>
            </div>

            <div className="lg:col-span-3">
              <select
                name="status"
                defaultValue={statusFilter}
                aria-label="Filter by status"
                className="w-full h-10 px-3 rounded-lg bg-surface text-sm text-foreground border border-border-strong focus:outline-none focus:ring-2 focus:ring-forest/20 focus:border-forest"
              >
                <option value="all">All Statuses</option>
                <option value="active">Active Only</option>
                <option value="inactive">Inactive Only</option>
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
              <span>Showing {filteredBatches.length} matching batch(es)</span>
              <Link href="/batches" className="font-medium text-forest hover:underline">
                Clear filters
              </Link>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Batch List */}
      {filteredBatches.length === 0 ? (
        <Card>
          <CardContent className="p-6">
            <EmptyState
              icon={GraduationCap}
              title={hasFilters ? "No matching batches found" : "No batches created yet"}
              description={
                hasFilters
                  ? "Try adjusting your search or filter selections."
                  : "Create your first coaching batch with subject, class timings, and student capacity."
              }
              actionLabel={hasFilters ? "Reset Filters" : "Create First Batch"}
              actionHref={hasFilters ? "/batches" : "/batches/new"}
            />
          </CardContent>
        </Card>
      ) : (
        <>
          {/* Desktop Table */}
          <Card className="hidden md:block overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-border bg-surface-muted/60 text-[11px] font-semibold uppercase tracking-wider text-foreground-muted">
                    <th className="py-3 px-4">Batch</th>
                    <th className="py-3 px-4">Subject &amp; Class</th>
                    <th className="py-3 px-4">Schedule</th>
                    <th className="py-3 px-4">Room</th>
                    <th className="py-3 px-4">Enrolled</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border text-sm">
                  {filteredBatches.map((batch) => {
                    const enrolled = countByBatch.get(batch.id) ?? 0;
                    return (
                      <tr
                        key={batch.id}
                        className="hover:bg-surface-muted/40 transition-colors"
                      >
                        <td className="py-3 px-4">
                          <Link
                            href={`/batches/${batch.id}`}
                            className="font-semibold text-foreground hover:text-forest"
                          >
                            {batch.name}
                          </Link>
                        </td>
                        <td className="py-3 px-4">
                          <p className="text-foreground-secondary font-medium">
                            {batch.subjects?.name ?? "—"}
                          </p>
                          <p className="text-xs text-foreground-muted">
                            {batch.class_grade}
                          </p>
                        </td>
                        <td className="py-3 px-4">
                          <p className="text-xs font-medium text-foreground">
                            {batch.days_of_week
                              .map((d) => DAY_LABELS[d] ?? d)
                              .join(", ")}
                          </p>
                          <p className="text-xs text-foreground-muted">
                            {formatTime12h(batch.start_time)} –{" "}
                            {formatTime12h(batch.end_time)}
                          </p>
                        </td>
                        <td className="py-3 px-4 text-foreground-secondary">
                          {batch.room || "—"}
                        </td>
                        <td className="py-3 px-4 tabular-nums font-medium text-foreground">
                          {batch.capacity !== null
                            ? `${enrolled} / ${batch.capacity}`
                            : enrolled}
                        </td>
                        <td className="py-3 px-4">
                          <Badge
                            variant={
                              batch.status === "active" ? "success" : "warning"
                            }
                          >
                            {batch.status === "active" ? "Active" : "Inactive"}
                          </Badge>
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center justify-end gap-3">
                            <Link
                              href={`/batches/${batch.id}`}
                              className="text-xs font-medium text-forest hover:underline"
                            >
                              Manage
                            </Link>
                            <Link
                              href={`/batches/${batch.id}/edit`}
                              className="text-xs font-medium text-foreground-secondary hover:text-foreground hover:underline"
                            >
                              Edit
                            </Link>
                            <DeleteBatchButton
                              batchId={batch.id}
                              batchName={batch.name}
                              classGrade={batch.class_grade}
                              subjectName={batch.subjects?.name ?? "—"}
                              enrolledCount={enrolled}
                              attendanceSessionCount={
                                attendanceCountByBatch.get(batch.id) ?? 0
                              }
                            />
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>

          {/* Mobile Cards */}
          <div className="grid grid-cols-1 gap-3 md:hidden">
            {filteredBatches.map((batch) => {
              const enrolled = countByBatch.get(batch.id) ?? 0;
              return (
                <Card key={batch.id}>
                  <CardContent className="p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <Link
                          href={`/batches/${batch.id}`}
                          className="text-base font-semibold text-foreground hover:text-forest"
                        >
                          {batch.name}
                        </Link>
                        <p className="text-xs text-foreground-secondary mt-0.5">
                          {batch.subjects?.name ?? "Subject"} • {batch.class_grade}
                        </p>
                      </div>
                      <Badge
                        variant={batch.status === "active" ? "success" : "warning"}
                      >
                        {batch.status === "active" ? "Active" : "Inactive"}
                      </Badge>
                    </div>

                    <div className="space-y-1 text-xs text-foreground-secondary">
                      <p className="flex items-center gap-1.5">
                        <Clock className="h-3.5 w-3.5 text-sage" />
                        <span>
                          {batch.days_of_week
                            .map((d) => DAY_LABELS[d] ?? d)
                            .join(", ")}{" "}
                          • {formatTime12h(batch.start_time)} –{" "}
                          {formatTime12h(batch.end_time)}
                        </span>
                      </p>
                      {batch.room && (
                        <p className="flex items-center gap-1.5">
                          <MapPin className="h-3.5 w-3.5 text-sage" />
                          <span>Room {batch.room}</span>
                        </p>
                      )}
                    </div>

                    <div className="pt-2 border-t border-border flex items-center justify-between text-xs">
                      <span className="font-medium text-foreground tabular-nums">
                        {batch.capacity !== null
                          ? `${enrolled} / ${batch.capacity} students`
                          : `${enrolled} students`}
                      </span>
                      <div className="flex items-center gap-3">
                        <Link
                          href={`/batches/${batch.id}`}
                          className="font-medium text-forest hover:underline"
                        >
                          Manage
                        </Link>
                        <Link
                          href={`/batches/${batch.id}/edit`}
                          className="font-medium text-foreground-secondary hover:underline"
                        >
                          Edit
                        </Link>
                        <DeleteBatchButton
                          batchId={batch.id}
                          batchName={batch.name}
                          classGrade={batch.class_grade}
                          subjectName={batch.subjects?.name ?? "—"}
                          enrolledCount={enrolled}
                          attendanceSessionCount={
                            attendanceCountByBatch.get(batch.id) ?? 0
                          }
                        />
                      </div>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
