"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { UserPlus, UserMinus, Users } from "lucide-react";
import {
  assignStudentToClassAction,
  removeStudentFromClassAction,
} from "@/lib/actions/classes";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Alert } from "@/components/ui/alert";
import { EmptyState } from "@/components/ui/empty-state";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";

export interface ClassDirectoryStudent {
  id: string;
  student_code: string;
  full_name: string;
  class_grade: string;
  student_phone: string | null;
  parent_phone: string;
  status: "active" | "inactive" | "archived";
  assigned_at: string;
}

export interface EligibleClassStudent {
  id: string;
  student_code: string;
  full_name: string;
  class_grade: string;
}

interface ClassStudentManagerProps {
  classId: string;
  classNameLabel: string;
  classStatus: "active" | "archived";
  academicYear: string;
  students: ClassDirectoryStudent[];
  eligibleStudents: EligibleClassStudent[];
  hasFilters: boolean;
}

const STATUS_BADGE: Record<
  ClassDirectoryStudent["status"],
  { label: string; variant: "success" | "warning" | "default" }
> = {
  active: { label: "Active", variant: "success" },
  inactive: { label: "Inactive", variant: "warning" },
  archived: { label: "Archived", variant: "default" },
};

export function ClassStudentManager({
  classId,
  classNameLabel,
  classStatus,
  academicYear,
  students,
  eligibleStudents,
  hasFilters,
}: ClassStudentManagerProps) {
  const router = useRouter();
  const [selectedStudentId, setSelectedStudentId] = React.useState("");
  const [isAssigning, setIsAssigning] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [success, setSuccess] = React.useState<string | null>(null);

  const [studentToRemove, setStudentToRemove] =
    React.useState<ClassDirectoryStudent | null>(null);
  const [isRemoving, setIsRemoving] = React.useState(false);

  async function handleAssign(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedStudentId) return;

    setIsAssigning(true);
    setError(null);
    setSuccess(null);

    const result = await assignStudentToClassAction(classId, selectedStudentId);
    setIsAssigning(false);

    if (!result.success) {
      setError(result.error ?? "Failed to add student to class.");
      return;
    }

    setSelectedStudentId("");
    setSuccess("Student added to class.");
    router.refresh();
  }

  async function handleConfirmRemove() {
    if (!studentToRemove) return;
    setIsRemoving(true);
    setError(null);
    setSuccess(null);

    const result = await removeStudentFromClassAction(
      classId,
      studentToRemove.id
    );
    setIsRemoving(false);

    if (!result.success) {
      setError(result.error ?? "Failed to remove student from class.");
      setStudentToRemove(null);
      return;
    }

    setStudentToRemove(null);
    setSuccess("Student removed from class (student profile & batches preserved).");
    router.refresh();
  }

  return (
    <div className="space-y-6">
      {/* Add Existing Student */}
      <Card>
        <CardHeader>
          <CardTitle>Add Existing Student to {classNameLabel}</CardTitle>
          <CardDescription>
            Each student can belong to one academic class in AY {academicYear}. Batch enrollments remain unchanged.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {error && <Alert variant="error">{error}</Alert>}
          {success && <Alert variant="success">{success}</Alert>}

          {classStatus !== "active" ? (
            <Alert variant="warning">
              This class is archived. Restore it in Edit Class to add students.
            </Alert>
          ) : eligibleStudents.length === 0 ? (
            <p className="text-xs text-foreground-muted">
              All active students are already assigned to a class for AY{" "}
              {academicYear}, or no students exist yet.{" "}
              <Link
                href="/students/new"
                className="text-forest font-medium hover:underline"
              >
                Add a new student
              </Link>
              .
            </p>
          ) : (
            <form
              onSubmit={handleAssign}
              className="flex flex-col sm:flex-row gap-3"
            >
              <select
                value={selectedStudentId}
                onChange={(e) => setSelectedStudentId(e.target.value)}
                aria-label="Select student to add to class"
                className="flex-1 h-10 px-3 rounded-lg bg-surface text-sm text-foreground border border-border-strong focus:outline-none focus:ring-2 focus:ring-forest/20 focus:border-forest"
              >
                <option value="">Select an existing student...</option>
                {eligibleStudents.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.full_name} ({s.student_code} • {s.class_grade})
                  </option>
                ))}
              </select>
              <Button
                type="submit"
                disabled={!selectedStudentId}
                isLoading={isAssigning}
              >
                <UserPlus className="h-4 w-4" aria-hidden="true" />
                <span>Add to Class</span>
              </Button>
            </form>
          )}
        </CardContent>
      </Card>

      {/* Class Student Directory */}
      <Card>
        <CardHeader>
          <CardTitle>Class Directory ({students.length})</CardTitle>
          <CardDescription>
            Students currently assigned to {classNameLabel}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {students.length === 0 ? (
            <EmptyState
              icon={Users}
              title={
                hasFilters
                  ? "No matching students in this class"
                  : `No students assigned to ${classNameLabel} yet`
              }
              description={
                hasFilters
                  ? "Try clearing your search or filter criteria."
                  : "Use the selector above to assign existing students to this class."
              }
              actionLabel={hasFilters ? "Reset Filters" : undefined}
              actionHref={hasFilters ? `/admin/classes/${classId}` : undefined}
            />
          ) : (
            <>
              {/* Desktop Table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-border bg-surface-muted/60 text-[11px] font-semibold uppercase tracking-wider text-foreground-muted">
                      <th className="py-3 px-3">Student ID</th>
                      <th className="py-3 px-3">Full Name</th>
                      <th className="py-3 px-3">Phone</th>
                      <th className="py-3 px-3">Status</th>
                      <th className="py-3 px-3">Assigned On</th>
                      <th className="py-3 px-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border text-sm">
                    {students.map((s) => {
                      const badge = STATUS_BADGE[s.status];
                      return (
                        <tr key={s.id} className="hover:bg-surface-muted/40">
                          <td className="py-3 px-3 font-mono text-xs text-foreground-secondary">
                            {s.student_code}
                          </td>
                          <td className="py-3 px-3">
                            <Link
                              href={`/students/${s.id}`}
                              className="font-semibold text-foreground hover:text-forest"
                            >
                              {s.full_name}
                            </Link>
                          </td>
                          <td className="py-3 px-3 font-mono text-xs text-foreground-secondary">
                            {s.student_phone || s.parent_phone}
                          </td>
                          <td className="py-3 px-3">
                            <Badge variant={badge.variant}>{badge.label}</Badge>
                          </td>
                          <td className="py-3 px-3 text-xs text-foreground-muted">
                            {new Date(s.assigned_at).toLocaleDateString("en-IN", {
                              dateStyle: "medium",
                            })}
                          </td>
                          <td className="py-3 px-3 text-right space-x-3">
                            <Link
                              href={`/students/${s.id}`}
                              className="text-xs font-medium text-forest hover:underline"
                            >
                              Profile
                            </Link>
                            <button
                              type="button"
                              onClick={() => setStudentToRemove(s)}
                              className="inline-flex items-center gap-1 text-xs font-medium text-danger hover:underline cursor-pointer"
                            >
                              <UserMinus className="h-3.5 w-3.5" />
                              <span>Remove</span>
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile Cards */}
              <div className="divide-y divide-border md:hidden">
                {students.map((s) => {
                  const badge = STATUS_BADGE[s.status];
                  return (
                    <div
                      key={s.id}
                      className="py-3.5 first:pt-0 last:pb-0 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <Link
                            href={`/students/${s.id}`}
                            className="text-sm font-semibold text-foreground hover:text-forest"
                          >
                            {s.full_name}
                          </Link>
                          <p className="font-mono text-xs text-foreground-muted">
                            {s.student_code} • {s.student_phone || s.parent_phone}
                          </p>
                        </div>
                        <Badge variant={badge.variant}>{badge.label}</Badge>
                      </div>
                      <div className="flex items-center justify-end gap-3 text-xs">
                        <Link
                          href={`/students/${s.id}`}
                          className="font-medium text-forest hover:underline"
                        >
                          Open Profile
                        </Link>
                        <button
                          type="button"
                          onClick={() => setStudentToRemove(s)}
                          className="inline-flex items-center gap-1 font-medium text-danger hover:underline cursor-pointer"
                        >
                          <UserMinus className="h-3.5 w-3.5" />
                          <span>Remove</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </CardContent>
      </Card>

      <ConfirmDialog
        open={Boolean(studentToRemove)}
        title="Remove student from class?"
        description={`Remove ${studentToRemove?.full_name ?? "this student"} from ${classNameLabel}? Their student profile and batch enrollments will remain intact.`}
        confirmLabel="Remove from Class"
        isLoading={isRemoving}
        onConfirm={handleConfirmRemove}
        onCancel={() => setStudentToRemove(null)}
      />
    </div>
  );
}
