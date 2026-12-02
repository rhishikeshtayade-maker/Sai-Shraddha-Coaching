"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Plus,
  GraduationCap,
  Clock,
  UserCheck,
  Users,
  ArrowRight,
  Unlink,
} from "lucide-react";
import {
  assignBatchToClassAction,
  removeBatchFromClassAction,
} from "@/lib/actions/classes";
import { DAY_LABELS, formatTime12h } from "@/lib/validations/batch";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Alert } from "@/components/ui/alert";
import { EmptyState } from "@/components/ui/empty-state";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";

export interface ClassBatchCardItem {
  id: string;
  name: string;
  subject_name: string;
  days_of_week: string[];
  start_time: string;
  end_time: string;
  status: "active" | "inactive";
  student_count: number;
  teacher_names: string[];
}

export interface EligibleBatchOption {
  id: string;
  name: string;
  subject_name: string;
  class_grade: string;
}

interface ClassBatchManagerProps {
  classId: string;
  classNameLabel: string;
  classStatus: "active" | "archived";
  assignedBatches: ClassBatchCardItem[];
  eligibleBatches: EligibleBatchOption[];
}

export function ClassBatchManager({
  classId,
  classNameLabel,
  classStatus,
  assignedBatches,
  eligibleBatches,
}: ClassBatchManagerProps) {
  const router = useRouter();
  const [selectedBatchId, setSelectedBatchId] = React.useState("");
  const [batchFilter, setBatchFilter] = React.useState<"active" | "inactive" | "all">(
    "active"
  );
  const [isAssigning, setIsAssigning] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [success, setSuccess] = React.useState<string | null>(null);

  const [batchToRemove, setBatchToRemove] =
    React.useState<ClassBatchCardItem | null>(null);
  const [isRemoving, setIsRemoving] = React.useState(false);

  const visibleBatches = assignedBatches.filter((b) =>
    batchFilter === "all" ? true : b.status === batchFilter
  );

  async function handleAssign(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedBatchId) return;

    setIsAssigning(true);
    setError(null);
    setSuccess(null);

    const result = await assignBatchToClassAction(classId, selectedBatchId);
    setIsAssigning(false);

    if (!result.success) {
      setError(result.error ?? "Failed to assign batch.");
      return;
    }

    setSelectedBatchId("");
    setSuccess("Batch assigned to class.");
    router.refresh();
  }

  async function handleConfirmRemove() {
    if (!batchToRemove) return;
    setIsRemoving(true);
    setError(null);
    setSuccess(null);

    const result = await removeBatchFromClassAction(classId, batchToRemove.id);
    setIsRemoving(false);

    if (!result.success) {
      setError(result.error ?? "Failed to remove batch from class.");
      setBatchToRemove(null);
      return;
    }

    setBatchToRemove(null);
    setSuccess("Batch removed from class (batch & student enrollments preserved).");
    router.refresh();
  }

  return (
    <Card>
      <CardHeader className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <CardTitle>Batches in {classNameLabel}</CardTitle>
          <CardDescription>
            Open a batch to view enrolled students, or assign existing batches to this class
          </CardDescription>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-border-strong bg-surface-muted p-0.5 text-xs">
            {(["active", "inactive", "all"] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setBatchFilter(tab)}
                className={`px-2.5 py-1 rounded-md font-medium capitalize transition-colors cursor-pointer ${
                  batchFilter === tab
                    ? "bg-surface text-foreground shadow-xs"
                    : "text-foreground-muted hover:text-foreground"
                }`}
              >
                {tab === "inactive" ? "Archived" : tab}
              </button>
            ))}
          </div>

          {classStatus === "active" && (
            <Link
              href={`/batches/new?classId=${classId}`}
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md text-xs font-semibold bg-forest text-white hover:bg-forest-hover transition-colors"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Create Batch</span>
            </Link>
          )}
        </div>
      </CardHeader>

      <CardContent className="space-y-5">
        {error && <Alert variant="error">{error}</Alert>}
        {success && <Alert variant="success">{success}</Alert>}

        {/* Assign Existing Batch */}
        {classStatus === "active" && eligibleBatches.length > 0 && (
          <form
            onSubmit={handleAssign}
            className="flex flex-col sm:flex-row gap-3 p-3.5 rounded-lg bg-surface-muted/50 border border-border"
          >
            <select
              value={selectedBatchId}
              onChange={(e) => setSelectedBatchId(e.target.value)}
              aria-label="Select existing batch to assign"
              className="flex-1 h-9 px-3 rounded-lg bg-surface text-sm text-foreground border border-border-strong focus:outline-none focus:ring-2 focus:ring-forest/20 focus:border-forest"
            >
              <option value="">Assign an existing batch to {classNameLabel}...</option>
              {eligibleBatches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name} ({b.subject_name} • {b.class_grade})
                </option>
              ))}
            </select>
            <Button
              type="submit"
              size="sm"
              disabled={!selectedBatchId}
              isLoading={isAssigning}
              className="h-9 px-4"
            >
              Assign Batch
            </Button>
          </form>
        )}

        {/* Batch Cards */}
        {visibleBatches.length === 0 ? (
          <EmptyState
            icon={GraduationCap}
            title={
              batchFilter === "active"
                ? `No active batches assigned to ${classNameLabel}`
                : "No batches match this filter"
            }
            description="Create a new batch for this class or assign an existing batch from the selector above."
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {visibleBatches.map((batch) => (
              <div
                key={batch.id}
                className="p-4 rounded-xl border border-border bg-surface hover:border-sage-border transition-colors flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <Link
                        href={`/batches/${batch.id}`}
                        className="text-sm font-bold text-foreground hover:text-forest truncate block"
                      >
                        {batch.name}
                      </Link>
                      <p className="text-xs text-foreground-muted mt-0.5">
                        {batch.subject_name}
                      </p>
                    </div>
                    <Badge
                      variant={batch.status === "active" ? "success" : "warning"}
                    >
                      {batch.status === "active" ? "Active" : "Inactive"}
                    </Badge>
                  </div>

                  <div className="space-y-1.5 text-xs text-foreground-secondary pt-2 border-t border-border">
                    <p className="flex items-center gap-2">
                      <Clock className="h-3.5 w-3.5 text-forest shrink-0" />
                      <span>
                        {batch.days_of_week
                          .map((d) => DAY_LABELS[d] ?? d)
                          .join(", ")}{" "}
                        •{" "}
                        <span className="tabular-nums font-medium text-foreground">
                          {formatTime12h(batch.start_time)} –{" "}
                          {formatTime12h(batch.end_time)}
                        </span>
                      </span>
                    </p>

                    <p className="flex items-center gap-2">
                      <UserCheck className="h-3.5 w-3.5 text-forest shrink-0" />
                      <span>
                        {batch.teacher_names.length > 0
                          ? `Teacher: ${batch.teacher_names.join(", ")}`
                          : "Teacher: Not assigned yet"}
                      </span>
                    </p>

                    <p className="flex items-center gap-2">
                      <Users className="h-3.5 w-3.5 text-forest shrink-0" />
                      <span className="tabular-nums font-medium text-foreground">
                        {batch.student_count}
                      </span>
                      <span>
                        {batch.student_count === 1
                          ? "enrolled student"
                          : "enrolled students"}
                      </span>
                    </p>
                  </div>
                </div>

                <div className="pt-2 border-t border-border flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setBatchToRemove(batch)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-foreground-muted hover:text-danger cursor-pointer"
                  >
                    <Unlink className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Remove from Class</span>
                  </button>

                  <Link
                    href={`/batches/${batch.id}`}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-forest hover:underline"
                  >
                    <span>View Students</span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>

      <ConfirmDialog
        open={Boolean(batchToRemove)}
        title="Remove batch from class?"
        description={`Unlink ${batchToRemove?.name ?? "this batch"} from ${classNameLabel}? The batch and all of its enrolled students will remain completely intact.`}
        confirmLabel="Remove from Class"
        isLoading={isRemoving}
        onConfirm={handleConfirmRemove}
        onCancel={() => setBatchToRemove(null)}
      />
    </Card>
  );
}
