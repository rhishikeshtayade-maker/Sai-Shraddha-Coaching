"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Layers, GraduationCap } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatClassLabel } from "@/lib/validations/class";

export interface AdminAttendanceClassOption {
  id: string;
  name: string;
  board: string | null;
  section: string | null;
  academic_year: string | null;
}

export interface AdminAttendanceBatchOption {
  id: string;
  name: string;
  class_id: string | null;
  subject_name: string | null;
}

interface AdminBatchSelectorProps {
  classes: AdminAttendanceClassOption[];
  batches: AdminAttendanceBatchOption[];
  selectedClassId: string;
  selectedBatchId: string;
  selectedDate: string;
}

export function AdminBatchSelector({
  classes,
  batches,
  selectedClassId,
  selectedBatchId,
  selectedDate,
}: AdminBatchSelectorProps) {
  const router = useRouter();

  const filteredBatches = React.useMemo(
    () =>
      selectedClassId
        ? batches.filter((b) => b.class_id === selectedClassId)
        : [],
    [batches, selectedClassId]
  );

  function handleClassChange(nextClassId: string) {
    const params = new URLSearchParams();
    if (nextClassId) params.set("classId", nextClassId);
    if (selectedDate) params.set("date", selectedDate);
    router.push(`/admin/attendance/mark?${params.toString()}`);
  }

  function handleBatchChange(nextBatchId: string) {
    const params = new URLSearchParams();
    if (selectedClassId) params.set("classId", selectedClassId);
    if (nextBatchId) params.set("batchId", nextBatchId);
    if (selectedDate) params.set("date", selectedDate);
    router.push(`/admin/attendance/mark?${params.toString()}`);
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Select Class &amp; Batch</CardTitle>
        <CardDescription>
          Choose an academic class first, then select a batch to load its enrolled students.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <label
            htmlFor="attendance-class-select"
            className="text-xs font-semibold text-foreground flex items-center gap-1.5"
          >
            <GraduationCap className="h-3.5 w-3.5 text-forest" aria-hidden="true" />
            <span>Academic Class *</span>
          </label>
          <select
            id="attendance-class-select"
            value={selectedClassId}
            onChange={(e) => handleClassChange(e.target.value)}
            className="w-full h-10 px-3 rounded-lg bg-surface text-sm text-foreground border border-border-strong focus:outline-none focus:ring-2 focus:ring-forest/20 focus:border-forest"
          >
            <option value="">Select an academic class...</option>
            {classes.map((cls) => (
              <option key={cls.id} value={cls.id}>
                {formatClassLabel(cls)}
                {cls.academic_year ? ` — ${cls.academic_year}` : ""}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="attendance-batch-select"
            className="text-xs font-semibold text-foreground flex items-center gap-1.5"
          >
            <Layers className="h-3.5 w-3.5 text-forest" aria-hidden="true" />
            <span>Batch *</span>
          </label>
          <select
            id="attendance-batch-select"
            value={selectedBatchId}
            disabled={!selectedClassId || filteredBatches.length === 0}
            onChange={(e) => handleBatchChange(e.target.value)}
            className="w-full h-10 px-3 rounded-lg bg-surface text-sm text-foreground border border-border-strong focus:outline-none focus:ring-2 focus:ring-forest/20 focus:border-forest disabled:opacity-60 disabled:cursor-not-allowed"
          >
            <option value="">
              {!selectedClassId
                ? "Select a class first..."
                : filteredBatches.length === 0
                ? "No active batches in this class"
                : "Select a batch..."}
            </option>
            {filteredBatches.map((batch) => (
              <option key={batch.id} value={batch.id}>
                {batch.name}
                {batch.subject_name ? ` (${batch.subject_name})` : ""}
              </option>
            ))}
          </select>
        </div>
      </CardContent>
    </Card>
  );
}
