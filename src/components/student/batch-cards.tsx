import Link from "next/link";
import { GraduationCap, Clock, MapPin, UserCheck, ArrowRight } from "lucide-react";
import { DAY_LABELS, formatTime12h } from "@/lib/validations/batch";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import type { StudentEnrolledBatch } from "@/lib/student/portal-data";

interface StudentBatchCardsProps {
  batches: StudentEnrolledBatch[];
}

export function StudentBatchCards({ batches }: StudentBatchCardsProps) {
  if (batches.length === 0) {
    return (
      <EmptyState
        icon={GraduationCap}
        title="No batches assigned yet"
        description="Once your coaching institute assigns you to a batch, your class schedule, subject, teacher, and classroom will appear here."
      />
    );
  }

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      {batches.map((batch) => (
        <div
          key={batch.id}
          className="p-4 rounded-xl border border-border bg-surface hover:border-sage-border transition-colors flex flex-col justify-between gap-3"
        >
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h3 className="text-sm font-semibold text-foreground truncate">
                  {batch.name}
                </h3>
                <p className="text-xs text-foreground-muted mt-0.5">
                  {batch.subject_name} • {batch.class_grade}
                </p>
              </div>
              <Badge variant="sage">Enrolled</Badge>
            </div>

            <div className="space-y-1.5 text-xs text-foreground-secondary pt-2 border-t border-border">
              <p className="flex items-center gap-2">
                <Clock className="h-3.5 w-3.5 text-forest shrink-0" aria-hidden="true" />
                <span>
                  {batch.days_of_week.map((d) => DAY_LABELS[d] ?? d).join(", ")} •{" "}
                  <span className="tabular-nums font-medium text-foreground">
                    {formatTime12h(batch.start_time)} – {formatTime12h(batch.end_time)}
                  </span>
                </span>
              </p>

              <p className="flex items-center gap-2">
                <UserCheck className="h-3.5 w-3.5 text-forest shrink-0" aria-hidden="true" />
                <span>
                  {batch.teacher_names.length > 0
                    ? `Teacher: ${batch.teacher_names.join(", ")}`
                    : "Teacher: Not assigned yet"}
                </span>
              </p>

              {batch.room && (
                <p className="flex items-center gap-2">
                  <MapPin className="h-3.5 w-3.5 text-forest shrink-0" aria-hidden="true" />
                  <span>Classroom: {batch.room}</span>
                </p>
              )}
            </div>
          </div>

          <div className="pt-2 border-t border-border flex justify-end">
            <Link
              href={`/student/batches/${batch.id}`}
              className="inline-flex items-center gap-1 text-xs font-semibold text-forest hover:underline"
            >
              <span>View Details</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        </div>
      ))}
    </div>
  );
}
