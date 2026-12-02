"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { UserPlus, UserMinus, Users } from "lucide-react";
import {
  enrollStudentInBatchAction,
  removeStudentFromBatchAction,
} from "@/lib/actions/batches";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Alert } from "@/components/ui/alert";
import { EmptyState } from "@/components/ui/empty-state";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";

export interface BatchEnrolledStudent {
  id: string;
  student_code: string;
  full_name: string;
  class_grade: string;
  parent_phone: string;
  enrolled_at: string;
}

export interface EligibleStudentOption {
  id: string;
  student_code: string;
  full_name: string;
  class_grade: string;
}

interface BatchEnrollmentManagerProps {
  batchId: string;
  batchStatus: "active" | "inactive";
  capacity: number | null;
  enrolledStudents: BatchEnrolledStudent[];
  eligibleStudents: EligibleStudentOption[];
}

export function BatchEnrollmentManager({
  batchId,
  batchStatus,
  capacity,
  enrolledStudents,
  eligibleStudents,
}: BatchEnrollmentManagerProps) {
  const router = useRouter();
  const [selectedStudentId, setSelectedStudentId] = React.useState("");
  const [isAssigning, setIsAssigning] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [success, setSuccess] = React.useState<string | null>(null);

  const [studentToRemove, setStudentToRemove] =
    React.useState<BatchEnrolledStudent | null>(null);
  const [isRemoving, setIsRemoving] = React.useState(false);

  const isAtCapacity =
    capacity !== null && enrolledStudents.length >= capacity;

  async function handleAssign(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedStudentId) return;

    setIsAssigning(true);
    setError(null);
    setSuccess(null);

    const result = await enrollStudentInBatchAction(batchId, selectedStudentId);
    setIsAssigning(false);

    if (!result.success) {
      setError(result.error ?? "Failed to assign student.");
      return;
    }

    setSelectedStudentId("");
    setSuccess("Student assigned to batch.");
    router.refresh();
  }

  async function handleConfirmRemove() {
    if (!studentToRemove) return;
    setIsRemoving(true);
    setError(null);
    setSuccess(null);

    const result = await removeStudentFromBatchAction(
      batchId,
      studentToRemove.id
    );
    setIsRemoving(false);

    if (!result.success) {
      setError(result.error ?? "Failed to remove student.");
      setStudentToRemove(null);
      return;
    }

    setStudentToRemove(null);
    setSuccess("Student removed from batch.");
    router.refresh();
  }

  return (
    <div className="space-y-6">
      {/* Assign Student Card */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2">
          <div>
            <CardTitle>Assign Student</CardTitle>
            <CardDescription>
              Enroll an active student into this batch. Students can belong to multiple batches.
            </CardDescription>
          </div>
          <Badge variant={isAtCapacity ? "warning" : "forest"}>
            {capacity !== null
              ? `${enrolledStudents.length} / ${capacity} Seats`
              : `${enrolledStudents.length} Enrolled`}
          </Badge>
        </CardHeader>
        <CardContent className="space-y-3">
          {error && <Alert variant="error">{error}</Alert>}
          {success && <Alert variant="success">{success}</Alert>}

          {batchStatus !== "active" ? (
            <Alert variant="warning">
              This batch is currently inactive. Activate it in Edit Batch before assigning new students.
            </Alert>
          ) : isAtCapacity ? (
            <Alert variant="warning">
              Batch capacity ({capacity}) is full. Increase capacity or remove a student to assign another.
            </Alert>
          ) : eligibleStudents.length === 0 ? (
            <p className="text-xs text-foreground-muted">
              All active students are already enrolled in this batch, or no students have been added yet.{" "}
              <Link href="/students/new" className="text-forest font-medium hover:underline">
                Add a student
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
                aria-label="Select student to assign"
                className="flex-1 h-10 px-3 rounded-lg bg-surface text-sm text-foreground border border-border-strong focus:outline-none focus:ring-2 focus:ring-forest/20 focus:border-forest"
              >
                <option value="">Select a student to assign...</option>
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
                <span>Assign Student</span>
              </Button>
            </form>
          )}
        </CardContent>
      </Card>

      {/* Enrolled Students List */}
      <Card>
        <CardHeader>
          <CardTitle>Enrolled Students ({enrolledStudents.length})</CardTitle>
          <CardDescription>
            Students currently attending this batch
          </CardDescription>
        </CardHeader>
        <CardContent>
          {enrolledStudents.length === 0 ? (
            <EmptyState
              icon={Users}
              title="No students enrolled yet"
              description="Use the Assign Student selector above to add students to this batch."
            />
          ) : (
            <>
              {/* Desktop Table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-border bg-surface-muted/60 text-[11px] font-semibold uppercase tracking-wider text-foreground-muted">
                      <th className="py-2.5 px-3">Student ID</th>
                      <th className="py-2.5 px-3">Name</th>
                      <th className="py-2.5 px-3">Class</th>
                      <th className="py-2.5 px-3">Parent Phone</th>
                      <th className="py-2.5 px-3">Enrolled On</th>
                      <th className="py-2.5 px-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border text-sm">
                    {enrolledStudents.map((s) => (
                      <tr key={s.id} className="hover:bg-surface-muted/40">
                        <td className="py-2.5 px-3 font-mono text-xs text-foreground-secondary">
                          {s.student_code}
                        </td>
                        <td className="py-2.5 px-3">
                          <Link
                            href={`/students/${s.id}`}
                            className="font-semibold text-foreground hover:text-forest"
                          >
                            {s.full_name}
                          </Link>
                        </td>
                        <td className="py-2.5 px-3 text-foreground-secondary">
                          {s.class_grade}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-xs text-foreground-secondary">
                          {s.parent_phone}
                        </td>
                        <td className="py-2.5 px-3 text-xs text-foreground-muted">
                          {new Date(s.enrolled_at).toLocaleDateString("en-IN", {
                            dateStyle: "medium",
                          })}
                        </td>
                        <td className="py-2.5 px-3 text-right">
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
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Mobile List */}
              <div className="divide-y divide-border md:hidden">
                {enrolledStudents.map((s) => (
                  <div
                    key={s.id}
                    className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <Link
                        href={`/students/${s.id}`}
                        className="text-sm font-semibold text-foreground hover:text-forest truncate block"
                      >
                        {s.full_name}
                      </Link>
                      <p className="text-xs text-foreground-muted">
                        {s.student_code} • {s.class_grade}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setStudentToRemove(s)}
                      className="shrink-0 inline-flex items-center gap-1 text-xs font-medium text-danger px-2.5 py-1.5 rounded-md border border-danger/25 hover:bg-danger-soft cursor-pointer"
                    >
                      <UserMinus className="h-3.5 w-3.5" />
                      <span>Remove</span>
                    </button>
                  </div>
                ))}
              </div>
            </>
          )}
        </CardContent>
      </Card>

      <ConfirmDialog
        open={Boolean(studentToRemove)}
        title="Remove student from batch?"
        description={`Remove ${studentToRemove?.full_name ?? "this student"} from this batch? Their student profile will remain intact.`}
        confirmLabel="Remove from Batch"
        isLoading={isRemoving}
        onConfirm={handleConfirmRemove}
        onCancel={() => setStudentToRemove(null)}
      />
    </div>
  );
}
