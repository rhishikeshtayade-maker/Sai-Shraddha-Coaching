import type { Metadata } from "next";
import Link from "next/link";
import { Plus, Layers, Users, GraduationCap, ArrowRight } from "lucide-react";
import { requireAdminWithInstitute } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { DeleteClassButton } from "@/components/classes/delete-class-button";
import { formatEducationBoard } from "@/lib/validations/class";
import type { AcademicClass } from "@/types/database";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Classes",
};

interface ClassesPageProps {
  searchParams: Promise<{
    year?: string;
    status?: string;
    deleted?: string;
    mode?: string;
  }>;
}

export default async function ClassesPage({ searchParams }: ClassesPageProps) {
  const ctx = await requireAdminWithInstitute();
  const supabase = await createClient();
  const params = await searchParams;

  const yearFilter = (params.year ?? "").trim();
  const statusFilter = (params.status ?? "active").trim();
  const deletedClassName = (params.deleted ?? "").trim();
  const deletedMode = (params.mode ?? "").trim();

  const [
    { data: classRows },
    { data: membershipRows },
    { data: batchRows },
    { data: attendanceRows },
    { data: testRows },
    { data: feeStructureRows },
  ] = await Promise.all([
    supabase
      .from("classes")
      .select("*")
      .eq("institute_id", ctx.institute.id)
      .is("deleted_at", null)
      .order("name", { ascending: true }),
    supabase
      .from("class_students")
      .select("class_id")
      .eq("institute_id", ctx.institute.id)
      .eq("status", "active"),
    supabase
      .from("batches")
      .select("id, class_id")
      .eq("institute_id", ctx.institute.id)
      .eq("status", "active")
      .not("class_id", "is", null)
      .is("deleted_at", null),
    supabase
      .from("attendance_sessions")
      .select("batch_id, batches!inner ( class_id )")
      .eq("institute_id", ctx.institute.id)
      .not("batches.class_id", "is", null),
    supabase
      .from("tests")
      .select("class_id")
      .eq("institute_id", ctx.institute.id),
    supabase
      .from("fee_structures")
      .select("class_id")
      .eq("institute_id", ctx.institute.id),
  ]);

  const countByClass = new Map<string, number>();
  for (const row of membershipRows ?? []) {
    countByClass.set(row.class_id, (countByClass.get(row.class_id) ?? 0) + 1);
  }

  const batchCountByClass = new Map<string, number>();
  for (const row of batchRows ?? []) {
    if (row.class_id) {
      batchCountByClass.set(
        row.class_id,
        (batchCountByClass.get(row.class_id) ?? 0) + 1
      );
    }
  }

  const attendanceCountByClass = new Map<string, number>();
  for (const row of attendanceRows ?? []) {
    const batchRel = Array.isArray(row.batches) ? row.batches[0] : row.batches;
    const cid = batchRel?.class_id as string | null | undefined;
    if (cid) {
      attendanceCountByClass.set(cid, (attendanceCountByClass.get(cid) ?? 0) + 1);
    }
  }

  const testCountByClass = new Map<string, number>();
  for (const row of testRows ?? []) {
    if (row.class_id) {
      testCountByClass.set(
        row.class_id,
        (testCountByClass.get(row.class_id) ?? 0) + 1
      );
    }
  }

  const feeStructureCountByClass = new Map<string, number>();
  for (const row of feeStructureRows ?? []) {
    if (row.class_id) {
      feeStructureCountByClass.set(
        row.class_id,
        (feeStructureCountByClass.get(row.class_id) ?? 0) + 1
      );
    }
  }

  const allClasses = (classRows ?? []) as AcademicClass[];
  const distinctYears = Array.from(
    new Set(allClasses.map((c) => c.academic_year).filter(Boolean))
  ).sort((a, b) => b.localeCompare(a));

  const filteredClasses = allClasses.filter((cls) => {
    if (statusFilter === "active" || statusFilter === "archived") {
      if (cls.status !== statusFilter) return false;
    }
    if (yearFilter && cls.academic_year !== yearFilter) {
      return false;
    }
    return true;
  });

  const hasFilters = Boolean(yearFilter || statusFilter !== "active");

  return (
    <div className="space-y-6">
      <PageHeader
        title="Classes"
        description={`Organize students by academic class and education board (${allClasses.length} total)`}
        actions={
          <Link
            href="/admin/classes/new"
            className="inline-flex items-center gap-2 h-9 px-4 rounded-lg text-sm font-medium bg-forest text-white hover:bg-forest-hover transition-colors"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Create Class</span>
          </Link>
        }
      />

      {/* Filters */}
      {deletedClassName && (
        <div
          role="status"
          className="rounded-lg border border-success/30 bg-success-soft px-4 py-3 text-sm text-success"
        >
          Class <span className="font-semibold">{deletedClassName}</span> has
          been {deletedMode === "hard_delete" ? "deleted" : "archived and removed from active classes"}.
          All student profiles, batch history, attendance, tests, and financial
          records remain intact.
        </div>
      )}
      <Card>
        <CardContent className="p-4">
          <form
            method="GET"
            action="/admin/classes"
            className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center"
          >
            <div className="sm:col-span-5">
              <select
                name="year"
                defaultValue={yearFilter}
                aria-label="Filter by academic year"
                className="w-full h-10 px-3 rounded-lg bg-surface text-sm text-foreground border border-border-strong focus:outline-none focus:ring-2 focus:ring-forest/20 focus:border-forest"
              >
                <option value="">All Academic Years</option>
                {distinctYears.map((yr) => (
                  <option key={yr} value={yr}>
                    AY {yr}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-5">
              <select
                name="status"
                defaultValue={statusFilter}
                aria-label="Filter by status"
                className="w-full h-10 px-3 rounded-lg bg-surface text-sm text-foreground border border-border-strong focus:outline-none focus:ring-2 focus:ring-forest/20 focus:border-forest"
              >
                <option value="active">Active Classes</option>
                <option value="archived">Archived Classes</option>
                <option value="all">All Statuses</option>
              </select>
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
            <div className="mt-3 flex items-center justify-between text-xs text-foreground-muted">
              <span>Showing {filteredClasses.length} matching class(es)</span>
              <Link
                href="/admin/classes"
                className="font-medium text-forest hover:underline"
              >
                Reset filters
              </Link>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Classes Cards */}
      {filteredClasses.length === 0 ? (
        <Card>
          <CardContent className="p-6">
            <EmptyState
              icon={Layers}
              title={hasFilters ? "No matching classes found" : "No classes created yet"}
              description={
                hasFilters
                  ? "Try adjusting your academic year or status filter."
                  : "Create academic classes such as Class 8, Class 9, or Class 10 to organize your student directory."
              }
              actionLabel={hasFilters ? "Reset Filters" : "Create First Class"}
              actionHref={hasFilters ? "/admin/classes" : "/admin/classes/new"}
            />
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredClasses.map((cls) => {
            const studentCount = countByClass.get(cls.id) ?? 0;
            const batchCount = batchCountByClass.get(cls.id) ?? 0;
            return (
              <Card
                key={cls.id}
                className="hover:border-sage-border transition-colors flex flex-col justify-between"
              >
                <CardContent className="p-5 flex flex-col justify-between h-full space-y-5">
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <Link
                          href={`/admin/classes/${cls.id}`}
                          className="text-base font-bold text-foreground hover:text-forest transition-colors block truncate"
                        >
                          {cls.name}
                        </Link>
                        <p className="text-xs text-foreground-muted mt-0.5">
                          {formatEducationBoard(cls.board, cls.section)
                            ? `${formatEducationBoard(cls.board, cls.section)} • `
                            : ""}
                          Academic Year {cls.academic_year}
                        </p>
                      </div>
                      <Badge
                        variant={cls.status === "active" ? "success" : "default"}
                      >
                        {cls.status === "active" ? "Active" : "Archived"}
                      </Badge>
                    </div>

                    <div className="flex flex-wrap items-center gap-4 text-sm text-foreground-secondary pt-2 border-t border-border">
                      <div className="flex items-center gap-1.5">
                        <GraduationCap className="h-4 w-4 text-forest shrink-0" aria-hidden="true" />
                        <span className="tabular-nums font-semibold text-foreground">
                          {batchCount}
                        </span>
                        <span className="text-xs text-foreground-muted">
                          {batchCount === 1 ? "batch" : "batches"}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Users className="h-4 w-4 text-forest shrink-0" aria-hidden="true" />
                        <span className="tabular-nums font-semibold text-foreground">
                          {studentCount}
                        </span>
                        <span className="text-xs text-foreground-muted">
                          {studentCount === 1 ? "student" : "students"}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <Link
                      href={`/admin/classes/${cls.id}`}
                      className="flex-1 h-9 px-3.5 inline-flex items-center justify-center gap-1.5 rounded-lg text-xs font-semibold bg-forest-soft text-forest border border-sage-border hover:bg-sage-border/50 transition-colors"
                    >
                      <span>View Students</span>
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                    <DeleteClassButton
                      classId={cls.id}
                      className={cls.name}
                      board={cls.board}
                      section={cls.section}
                      academicYear={cls.academic_year}
                      batchCount={batchCount}
                      studentCount={studentCount}
                      attendanceCount={attendanceCountByClass.get(cls.id) ?? 0}
                      testCount={testCountByClass.get(cls.id) ?? 0}
                      feeStructureCount={
                        feeStructureCountByClass.get(cls.id) ?? 0
                      }
                    />
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
