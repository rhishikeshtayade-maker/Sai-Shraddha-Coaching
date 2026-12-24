import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowLeft,
  Pencil,
  Download,
  Search,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { requireAdminWithInstitute } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ArchiveClassButton } from "@/components/classes/archive-class-button";
import {
  ClassStudentManager,
  type ClassDirectoryStudent,
  type EligibleClassStudent,
} from "@/components/classes/class-student-manager";
import {
  ClassBatchManager,
  type ClassBatchCardItem,
  type EligibleBatchOption,
} from "@/components/classes/class-batch-manager";
import { formatClassLabel } from "@/lib/validations/class";
import type { AcademicClass } from "@/types/database";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Class Directory",
};

const PAGE_SIZE = 15;

interface ClassDetailPageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<{
    q?: string;
    batch?: string;
    status?: string;
    page?: string;
  }>;
}

export default async function ClassDetailPage({
  params,
  searchParams,
}: ClassDetailPageProps) {
  const ctx = await requireAdminWithInstitute();
  const supabase = await createClient();
  const { id } = await params;
  const queryParams = await searchParams;

  const q = (queryParams.q ?? "").trim();
  const batchFilter = (queryParams.batch ?? "").trim();
  const statusFilter = (queryParams.status ?? "all").trim();
  const currentPage = Math.max(1, Number(queryParams.page) || 1);

  const { data: classData, error } = await supabase
    .from("classes")
    .select("*")
    .eq("id", id)
    .eq("institute_id", ctx.institute.id)
    .is("deleted_at", null)
    .single();

  if (error || !classData) {
    notFound();
  }

  const cls = classData as AcademicClass;
  const classNameLabel = formatClassLabel(cls);

  const [
    { data: batchOptions },
    { data: classMemberRows },
    { data: yearAssignedRows },
    { data: allInstituteStudents },
    { data: batchTeacherRows },
    { data: batchEnrollmentRows },
  ] = await Promise.all([
    supabase
      .from("batches")
      .select(
        "id, name, class_grade, class_id, days_of_week, start_time, end_time, status, subjects ( name )"
      )
      .eq("institute_id", ctx.institute.id)
      .is("deleted_at", null)
      .order("name", { ascending: true }),
    supabase
      .from("class_students")
      .select(
        `
        assigned_at,
        students!inner (
          id,
          student_code,
          full_name,
          class_grade,
          student_phone,
          parent_phone,
          status,
          deleted_at
        )
      `
      )
      .eq("class_id", cls.id)
      .eq("institute_id", ctx.institute.id)
      .eq("status", "active")
      .order("assigned_at", { ascending: false }),
    supabase
      .from("class_students")
      .select("student_id")
      .eq("institute_id", ctx.institute.id)
      .eq("status", "active")
      .ilike("academic_year", cls.academic_year),
    supabase
      .from("students")
      .select("id, student_code, full_name, class_grade, status")
      .eq("institute_id", ctx.institute.id)
      .neq("status", "archived")
      .is("deleted_at", null)
      .order("full_name", { ascending: true }),
    supabase
      .from("batch_teachers")
      .select("batch_id, profiles!inner ( full_name )")
      .eq("institute_id", ctx.institute.id)
      .eq("status", "active"),
    supabase
      .from("batch_students")
      .select("batch_id")
      .eq("institute_id", ctx.institute.id)
      .eq("status", "active"),
  ]);

  let batchStudentSet: Set<string> | null = null;
  if (batchFilter) {
    const { data: batchEnrollments } = await supabase
      .from("batch_students")
      .select("student_id")
      .eq("institute_id", ctx.institute.id)
      .eq("batch_id", batchFilter)
      .eq("status", "active");
    batchStudentSet = new Set(
      (batchEnrollments ?? []).map((b) => b.student_id)
    );
  }

  const allAssignedStudents: ClassDirectoryStudent[] = (classMemberRows ?? [])
    .map((row) => {
      const s = Array.isArray(row.students) ? row.students[0] : row.students;
      if (!s || s.deleted_at || s.status === "archived") return null;
      return {
        id: s.id as string,
        student_code: s.student_code as string,
        full_name: s.full_name as string,
        class_grade: s.class_grade as string,
        student_phone: (s.student_phone as string | null) ?? null,
        parent_phone: s.parent_phone as string,
        status: s.status as ClassDirectoryStudent["status"],
        assigned_at: row.assigned_at as string,
      };
    })
    .filter((s): s is ClassDirectoryStudent => s !== null);

  const filteredStudents = allAssignedStudents.filter((s) => {
    if (statusFilter === "active" || statusFilter === "inactive") {
      if (s.status !== statusFilter) return false;
    }
    if (batchStudentSet && !batchStudentSet.has(s.id)) {
      return false;
    }
    if (q) {
      const needle = q.toLowerCase();
      const matches =
        s.full_name.toLowerCase().includes(needle) ||
        s.student_code.toLowerCase().includes(needle) ||
        (s.student_phone?.toLowerCase().includes(needle) ?? false) ||
        s.parent_phone.toLowerCase().includes(needle);
      if (!matches) return false;
    }
    return true;
  });

  const totalCount = filteredStudents.length;
  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedStudents = filteredStudents.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE
  );

  const yearAssignedSet = new Set(
    (yearAssignedRows ?? []).map((r) => r.student_id)
  );
  const eligibleStudents: EligibleClassStudent[] = (allInstituteStudents ?? [])
    .filter((s) => !yearAssignedSet.has(s.id))
    .map((s) => ({
      id: s.id,
      student_code: s.student_code,
      full_name: s.full_name,
      class_grade: s.class_grade,
    }));

  const hasFilters = Boolean(q || batchFilter || statusFilter !== "all");

  function buildPageHref(page: number) {
    const sp = new URLSearchParams();
    if (q) sp.set("q", q);
    if (batchFilter) sp.set("batch", batchFilter);
    if (statusFilter !== "all") sp.set("status", statusFilter);
    if (page > 1) sp.set("page", String(page));
    const qs = sp.toString();
    return qs ? `/admin/classes/${cls.id}?${qs}` : `/admin/classes/${cls.id}`;
  }

  const studentCountByBatch = new Map<string, number>();
  for (const row of batchEnrollmentRows ?? []) {
    studentCountByBatch.set(
      row.batch_id,
      (studentCountByBatch.get(row.batch_id) ?? 0) + 1
    );
  }

  const teachersByBatch = new Map<string, string[]>();
  for (const row of batchTeacherRows ?? []) {
    const p = Array.isArray(row.profiles) ? row.profiles[0] : row.profiles;
    const name = p?.full_name ? String(p.full_name).trim() : "";
    if (!name) continue;
    const list = teachersByBatch.get(row.batch_id) ?? [];
    if (!list.includes(name)) list.push(name);
    teachersByBatch.set(row.batch_id, list);
  }

  const assignedBatches: ClassBatchCardItem[] = [];
  const eligibleBatches: EligibleBatchOption[] = [];

  for (const b of batchOptions ?? []) {
    const subj = Array.isArray(b.subjects) ? b.subjects[0] : b.subjects;
    const subjectName = (subj?.name as string) ?? "Subject";
    if (b.class_id === cls.id) {
      assignedBatches.push({
        id: b.id,
        name: b.name,
        subject_name: subjectName,
        days_of_week: (b.days_of_week as string[]) ?? [],
        start_time: b.start_time,
        end_time: b.end_time,
        status: b.status as "active" | "inactive",
        student_count: studentCountByBatch.get(b.id) ?? 0,
        teacher_names: teachersByBatch.get(b.id) ?? [],
      });
    } else if (b.status === "active") {
      eligibleBatches.push({
        id: b.id,
        name: b.name,
        subject_name: subjectName,
        class_grade: b.class_grade,
      });
    }
  }

  const activeBatchCount = assignedBatches.filter(
    (b) => b.status === "active"
  ).length;

  return (
    <div className="space-y-6">
      <PageHeader
        title={classNameLabel}
        description={`Academic Year ${cls.academic_year} • ${activeBatchCount} active batch(es) • ${allAssignedStudents.length} assigned student(s)`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={cls.status === "active" ? "success" : "default"}>
              {cls.status === "active" ? "Active" : "Archived"}
            </Badge>
            <Link
              href="/admin/classes"
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md text-xs font-medium bg-surface border border-border-strong text-foreground hover:bg-surface-muted transition-colors"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>All Classes</span>
            </Link>
            <a
              href={`/api/admin/classes/${cls.id}/export`}
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md text-xs font-medium bg-surface border border-border-strong text-foreground hover:bg-surface-muted transition-colors"
            >
              <Download className="h-3.5 w-3.5 text-forest" aria-hidden="true" />
              <span>Export CSV</span>
            </a>
            <Link
              href={`/admin/classes/${cls.id}/edit`}
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md text-xs font-medium bg-forest text-white hover:bg-forest-hover transition-colors"
            >
              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Edit</span>
            </Link>
            {cls.status !== "archived" && (
              <ArchiveClassButton
                classId={cls.id}
                classNameLabel={classNameLabel}
              />
            )}
          </div>
        }
      />

      <ClassBatchManager
        classId={cls.id}
        classNameLabel={classNameLabel}
        classStatus={cls.status}
        assignedBatches={assignedBatches}
        eligibleBatches={eligibleBatches}
      />

      {/* Search & Filters */}
      <Card>
        <CardContent className="p-4">
          <form
            method="GET"
            action={`/admin/classes/${cls.id}`}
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
                placeholder="Search student name, ID, or phone..."
                aria-label="Search class students"
                className="w-full h-10 pl-9 pr-3 rounded-lg bg-surface text-sm text-foreground placeholder:text-foreground-muted border border-border-strong focus:outline-none focus:ring-2 focus:ring-forest/20 focus:border-forest"
              />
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

            <div className="lg:col-span-3">
              <select
                name="status"
                defaultValue={statusFilter}
                aria-label="Filter by student status"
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
              <span>Showing {totalCount} matching student(s)</span>
              <Link
                href={`/admin/classes/${cls.id}`}
                className="font-medium text-forest hover:underline"
              >
                Clear filters
              </Link>
            </div>
          )}
        </CardContent>
      </Card>

      <ClassStudentManager
        classId={cls.id}
        classNameLabel={classNameLabel}
        classStatus={cls.status}
        academicYear={cls.academic_year}
        students={paginatedStudents}
        eligibleStudents={eligibleStudents}
        hasFilters={hasFilters}
      />

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between pt-2">
          <p className="text-xs text-foreground-muted">
            Page {safePage} of {totalPages}
          </p>
          <div className="flex items-center gap-2">
            {safePage > 1 ? (
              <Link
                href={buildPageHref(safePage - 1)}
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

            {safePage < totalPages ? (
              <Link
                href={buildPageHref(safePage + 1)}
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
    </div>
  );
}
