import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowLeft,
  CalendarDays,
  Clock,
  MapPin,
  UserCheck,
  ClipboardCheck,
  FileSpreadsheet,
} from "lucide-react";
import { getStudentPortalData } from "@/lib/student/portal-data";
import { DAY_LABELS, formatTime12h } from "@/lib/validations/batch";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Batch Details",
};

interface StudentBatchDetailPageProps {
  params: Promise<{ id: string }>;
}

export default async function StudentBatchDetailPage({
  params,
}: StudentBatchDetailPageProps) {
  const { id } = await params;
  const data = await getStudentPortalData();
  const batch = data.enrolledBatches.find((b) => b.id === id);

  if (!batch) {
    notFound();
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={batch.name}
        description={`${batch.subject_name} • ${batch.class_grade}`}
        actions={
          <div className="flex items-center gap-2">
            <Badge variant="sage">Enrolled</Badge>
            <Link
              href="/student/batches"
              className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg text-sm font-medium bg-surface border border-border-strong text-foreground hover:bg-surface-muted transition-colors"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>My Batches</span>
            </Link>
          </div>
        }
      />

      <Card>
        <CardHeader>
          <CardTitle>Class Schedule &amp; Details</CardTitle>
        </CardHeader>
        <CardContent className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-sm">
          <div className="flex items-start gap-2.5">
            <CalendarDays className="h-4 w-4 text-forest mt-0.5 shrink-0" />
            <div>
              <p className="text-xs text-foreground-muted">Class Days</p>
              <p className="font-medium text-foreground mt-0.5">
                {batch.days_of_week.map((d) => DAY_LABELS[d] ?? d).join(", ")}
              </p>
            </div>
          </div>

          <div className="flex items-start gap-2.5">
            <Clock className="h-4 w-4 text-forest mt-0.5 shrink-0" />
            <div>
              <p className="text-xs text-foreground-muted">Timing</p>
              <p className="font-medium text-foreground mt-0.5 tabular-nums">
                {formatTime12h(batch.start_time)} – {formatTime12h(batch.end_time)}
              </p>
            </div>
          </div>

          <div className="flex items-start gap-2.5">
            <UserCheck className="h-4 w-4 text-forest mt-0.5 shrink-0" />
            <div>
              <p className="text-xs text-foreground-muted">Teacher</p>
              <p className="font-medium text-foreground mt-0.5">
                {batch.teacher_names.length > 0
                  ? batch.teacher_names.join(", ")
                  : "Not assigned yet"}
              </p>
            </div>
          </div>

          <div className="flex items-start gap-2.5">
            <MapPin className="h-4 w-4 text-forest mt-0.5 shrink-0" />
            <div>
              <p className="text-xs text-foreground-muted">Classroom</p>
              <p className="font-medium text-foreground mt-0.5">
                {batch.room || "Not assigned"}
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Link
          href={`/student/attendance?batchId=${batch.id}`}
          className="block group"
        >
          <Card className="h-full hover:border-sage-border transition-colors">
            <CardContent className="p-5 flex items-start gap-3">
              <div className="h-10 w-10 rounded-lg bg-forest-soft text-forest flex items-center justify-center shrink-0">
                <ClipboardCheck className="h-5 w-5" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-foreground group-hover:text-forest transition-colors">
                  View Batch Attendance
                </p>
                <p className="text-xs text-foreground-muted mt-0.5 leading-relaxed">
                  Check your present/absent history and attendance percentage for{" "}
                  {batch.name}.
                </p>
              </div>
            </CardContent>
          </Card>
        </Link>

        <Link href="/student/tests" className="block group">
          <Card className="h-full hover:border-sage-border transition-colors">
            <CardContent className="p-5 flex items-start gap-3">
              <div className="h-10 w-10 rounded-lg bg-sage-soft text-forest flex items-center justify-center shrink-0">
                <FileSpreadsheet className="h-5 w-5" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-foreground group-hover:text-forest transition-colors">
                  View Tests &amp; Results
                </p>
                <p className="text-xs text-foreground-muted mt-0.5 leading-relaxed">
                  Open upcoming tests, take online MCQs, and check your published
                  scores.
                </p>
              </div>
            </CardContent>
          </Card>
        </Link>
      </div>
    </div>
  );
}
