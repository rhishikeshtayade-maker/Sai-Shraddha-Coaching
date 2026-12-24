import type { Metadata } from "next";
import Link from "next/link";
import { Plus, Search, Users, ChevronLeft, ChevronRight } from "lucide-react";
import { requireAdminWithInstitute } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Alert } from "@/components/ui/alert";
import { EmptyState } from "@/components/ui/empty-state";
import { DeleteStudentButton } from "@/components/students/delete-student-button";
import type { Student } from "@/types/database";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Students",
};

const PAGE_SIZE = 15;

interface StudentsPageProps {
  searchParams: Promise<{
    q?: string;
    class?: string;
    batch?: string;
    status?: string;
    page?: string;
    deleted?: string;
  }>;
}

const STATUS_BADGE: Record<
  Student["status"],
  { label: string; variant: "success" | "warning" | "default" }
> = {
  active: { label: "Active", variant: "success" },
  inactive: { label: "Inactive", variant: "warning" },
  archived: { label: "Archived", variant: "default" },
};

export default async function StudentsPage({ searchParams }: StudentsPageProps) {
  const ctx = await requireAdminWithInstitute();
  const supabase = await createClient();
  const params = await searchParams;

  const q = (params.q ?? "").trim();
  const classFilter = (params.class ?? "").trim();
  const batchFilter = (params.batch ?? "").trim();
  const statusFilter = (params.status ?? "active_only").trim();
  const currentPage = Math.max(1, Number(params.page) || 1);

  // Fetch institute batches & distinct classes for filter dropdowns
  const [{ data: batchOptions }, { data: classRows }] = await Promise.all([
    supabase
      .from("batches")
      .select("id, name, class_grade")
      .eq("institute_id", ctx.institute.id)
      .is("deleted_at", null)
      .order("name", { ascending: true }),
    supabase
      .from("students")
      .select("class_grade")
      .eq("institute_id", ctx.institute.id)
      .is("deleted_at", null),
  ]);

  const distinctClasses = Array.from(
    new Set((classRows ?? []).map((r) => r.class_grade).filter(Boolean))
  ).sort();

  // If filtering by batch, resolve enrolled student IDs first
  let batchStudentIds: string[] | null = null;
  if (batchFilter) {
    const { data: enrollments } = await supabase
      .from("batch_students")
      .select("student_id")
      .eq("institute_id", ctx.institute.id)
      .eq("batch_id", batchFilter)
      .eq("status", "active");

    batchStudentIds = (enrollments ?? []).map((e) => e.student_id);
  }

  let query = supabase
    .from("students")
    .select("*", { count: "exact" })
    .eq("institute_id", ctx.institute.id)
    .is("deleted_at", null);

  if (statusFilter === "active_only") {
    query = query.neq("status", "archived");
  } else if (statusFilter === "active" || statusFilter === "inactive" || statusFilter === "archived") {
    query = query.eq("status", statusFilter);
  }

  if (classFilter) {
    query = query.eq("class_grade", classFilter);
  }

  if (batchStudentIds !== null) {
    if (batchStudentIds.length === 0) {
      // No students in this batch; force empty result cleanly
      query = query.in("id", ["00000000-0000-0000-0000-000000000000"]);
    } else {
      query = query.in("id", batchStudentIds);
    }
  }

  if (q) {
    const safeQ = q.replace(/[%_]/g, "");
    query = query.or(
      `full_name.ilike.%${safeQ}%,student_code.ilike.%${safeQ}%,class_grade.ilike.%${safeQ}%,parent_phone.ilike.%${safeQ}%`
    );
  }

  const from = (currentPage - 1) * PAGE_SIZE;
  const to = from + PAGE_SIZE - 1;

  const { data: studentRows, count } = await query
    .order("created_at", { ascending: false })
    .range(from, to);

  const students = (studentRows ?? []) as Student[];
  const totalCount = count ?? 0;
  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));

  function buildPageHref(page: number) {
    const sp = new URLSearchParams();
    if (q) sp.set("q", q);
    if (classFilter) sp.set("class", classFilter);
    if (batchFilter) sp.set("batch", batchFilter);
    if (statusFilter && statusFilter !== "active_only") sp.set("status", statusFilter);
    if (page > 1) sp.set("page", String(page));
    const qs = sp.toString();
    return qs ? `/students?${qs}` : "/students";
  }

  const hasFilters = Boolean(
    q || classFilter || batchFilter || (statusFilter && statusFilter !== "active_only")
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Students"
        description={`Manage enrolled students, parent contacts, and profiles (${totalCount} total)`}
        actions={
          <Link
            href="/students/new"
            className="inline-flex items-center gap-2 h-9 px-4 rounded-lg text-sm font-medium bg-forest text-white hover:bg-forest-hover transition-colors"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Add Student</span>
          </Link>
        }
      />

      {params.deleted === "1" && (
        <Alert variant="success">
          Student permanently deleted successfully.
        </Alert>
      )}

      {/* Search & Filters */}
      <Card>
        <CardContent className="p-4">
          <form method="GET" action="/students" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3">
            <div className="lg:col-span-4 relative">
              <Search
                className="h-4 w-4 text-foreground-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                name="q"
                defaultValue={q}
                placeholder="Search name, ID, class, parent phone..."
                aria-label="Search students"
                className="w-full h-10 pl-9 pr-3 rounded-lg bg-surface text-sm text-foreground placeholder:text-foreground-muted border border-border-strong focus:outline-none focus:ring-2 focus:ring-forest/20 focus:border-forest"
              />
            </div>

            <div className="lg:col-span-2">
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
                name="batch"
                defaultValue={batchFilter}
                aria-label="Filter by batch"
                className="w-full h-10 px-3 rounded-lg bg-surface text-sm text-foreground border border-border-strong focus:outline-none focus:ring-2 focus:ring-forest/20 focus:border-forest"
              >
                <option value="">All Batches</option>
                {(batchOptions ?? []).map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} ({b.class_grade})
                  </option>
                ))}
              </select>
            </div>

            <div className="lg:col-span-2">
              <select
                name="status"
                defaultValue={statusFilter}
                aria-label="Filter by status"
                className="w-full h-10 px-3 rounded-lg bg-surface text-sm text-foreground border border-border-strong focus:outline-none focus:ring-2 focus:ring-forest/20 focus:border-forest"
              >
                <option value="active_only">Active &amp; Inactive</option>
                <option value="active">Active Only</option>
                <option value="inactive">Inactive Only</option>
                <option value="archived">Archived</option>
                <option value="all">All Statuses</option>
              </select>
            </div>

            <div className="lg:col-span-1 flex gap-2">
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
              <span>Showing {totalCount} matching student(s)</span>
              <Link href="/students" className="font-medium text-forest hover:underline">
                Clear filters
              </Link>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Student List */}
      {students.length === 0 ? (
        <Card>
          <CardContent className="p-6">
            <EmptyState
              icon={Users}
              title={hasFilters ? "No matching students found" : "No students added yet"}
              description={
                hasFilters
                  ? "Try adjusting your search query or filter selections."
                  : "Add your first student to generate their unique Student ID, link parent contact details, and enroll them into batches."
              }
              actionLabel={hasFilters ? "Reset Filters" : "Add First Student"}
              actionHref={hasFilters ? "/students" : "/students/new"}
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
                    <th className="py-3 px-4">Student ID</th>
                    <th className="py-3 px-4">Name</th>
                    <th className="py-3 px-4">Class / Grade</th>
                    <th className="py-3 px-4">Parent / Guardian</th>
                    <th className="py-3 px-4">Parent Phone</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border text-sm">
                  {students.map((student) => {
                    const badge = STATUS_BADGE[student.status];
                    return (
                      <tr
                        key={student.id}
                        className="hover:bg-surface-muted/40 transition-colors"
                      >
                        <td className="py-3 px-4 font-mono text-xs font-medium text-foreground-secondary">
                          {student.student_code}
                        </td>
                        <td className="py-3 px-4">
                          <Link
                            href={`/students/${student.id}`}
                            className="font-semibold text-foreground hover:text-forest transition-colors"
                          >
                            {student.full_name}
                          </Link>
                          {student.school && (
                            <p className="text-xs text-foreground-muted truncate max-w-[200px]">
                              {student.school}
                            </p>
                          )}
                        </td>
                        <td className="py-3 px-4 text-foreground-secondary">
                          {student.class_grade}
                        </td>
                        <td className="py-3 px-4 text-foreground-secondary">
                          {student.parent_name}
                        </td>
                        <td className="py-3 px-4 font-mono text-xs text-foreground-secondary">
                          {student.parent_phone}
                        </td>
                        <td className="py-3 px-4">
                          <Badge variant={badge.variant}>{badge.label}</Badge>
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center justify-end gap-3">
                            <Link
                              href={`/students/${student.id}`}
                              className="text-xs font-medium text-forest hover:underline"
                            >
                              View
                            </Link>
                            <Link
                              href={`/students/${student.id}/edit`}
                              className="text-xs font-medium text-foreground-secondary hover:text-foreground hover:underline"
                            >
                              Edit
                            </Link>
                            <DeleteStudentButton
                              studentId={student.id}
                              studentCode={student.student_code}
                              fullName={student.full_name}
                              classGrade={student.class_grade}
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
            {students.map((student) => {
              const badge = STATUS_BADGE[student.status];
              return (
                <Card key={student.id}>
                  <CardContent className="p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-mono text-[11px] text-foreground-muted">
                          {student.student_code}
                        </p>
                        <Link
                          href={`/students/${student.id}`}
                          className="text-base font-semibold text-foreground hover:text-forest"
                        >
                          {student.full_name}
                        </Link>
                        <p className="text-xs text-foreground-secondary mt-0.5">
                          {student.class_grade}
                          {student.school ? ` • ${student.school}` : ""}
                        </p>
                      </div>
                      <Badge variant={badge.variant}>{badge.label}</Badge>
                    </div>

                    <div className="text-xs text-foreground-secondary pt-2 border-t border-border flex items-center justify-between">
                      <div>
                        <span className="text-foreground-muted">Parent: </span>
                        <span className="font-medium">{student.parent_name}</span>
                        <span className="block font-mono text-[11px] text-foreground-muted mt-0.5">
                          {student.parent_phone}
                        </span>
                      </div>
                      <div className="flex items-center gap-3">
                        <Link
                          href={`/students/${student.id}`}
                          className="font-medium text-forest hover:underline"
                        >
                          View
                        </Link>
                        <Link
                          href={`/students/${student.id}/edit`}
                          className="font-medium text-foreground-secondary hover:underline"
                        >
                          Edit
                        </Link>
                        <DeleteStudentButton
                          studentId={student.id}
                          studentCode={student.student_code}
                          fullName={student.full_name}
                          classGrade={student.class_grade}
                        />
                      </div>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex items-center justify-between pt-2">
              <p className="text-xs text-foreground-muted">
                Page {currentPage} of {totalPages}
              </p>
              <div className="flex items-center gap-2">
                {currentPage > 1 ? (
                  <Link
                    href={buildPageHref(currentPage - 1)}
                    className="inline-flex items-center gap-1 h-8 px-3 rounded-md text-xs font-medium bg-surface border border-border-strong text-foreground hover:bg-surface-muted"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                    <span>Previous</span>
                  </Link>
                ) : (
                  <span className="inline-flex items-center gap-1 h-8 px-3 rounded-md text-xs font-medium bg-surface-muted border border-border text-foreground-muted opacity-60">
                    <ChevronLeft className="h-3.5 w-3.5" />
                    <span>Previous</span>
                  </span>
                )}

                {currentPage < totalPages ? (
                  <Link
                    href={buildPageHref(currentPage + 1)}
                    className="inline-flex items-center gap-1 h-8 px-3 rounded-md text-xs font-medium bg-surface border border-border-strong text-foreground hover:bg-surface-muted"
                  >
                    <span>Next</span>
                    <ChevronRight className="h-3.5 w-3.5" />
                  </Link>
                ) : (
                  <span className="inline-flex items-center gap-1 h-8 px-3 rounded-md text-xs font-medium bg-surface-muted border border-border text-foreground-muted opacity-60">
                    <span>Next</span>
                    <ChevronRight className="h-3.5 w-3.5" />
                  </span>
                )}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
