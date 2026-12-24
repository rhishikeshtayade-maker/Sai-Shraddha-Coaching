import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { requireAdminWithInstitute } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { BatchForm, type ClassSelectOption } from "@/components/batches/batch-form";
import { formatClassLabel } from "@/lib/validations/class";
import type { BatchWithSubject } from "@/types/database";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Edit Batch",
};

interface EditBatchPageProps {
  params: Promise<{ id: string }>;
}

export default async function EditBatchPage({ params }: EditBatchPageProps) {
  const ctx = await requireAdminWithInstitute();
  const supabase = await createClient();
  const { id } = await params;

  const [{ data: batchData, error }, { data: classRows }] = await Promise.all([
    supabase
      .from("batches")
      .select("*, subjects ( id, name )")
      .eq("id", id)
      .eq("institute_id", ctx.institute.id)
      .is("deleted_at", null)
      .single(),
    supabase
      .from("classes")
      .select("id, name, board, section, academic_year")
      .eq("institute_id", ctx.institute.id)
      .eq("status", "active")
      .is("deleted_at", null)
      .order("name", { ascending: true }),
  ]);

  if (error || !batchData) {
    notFound();
  }

  const batch = batchData as BatchWithSubject;
  const classOptions: ClassSelectOption[] = (classRows ?? []).map((c) => ({
    id: c.id,
    name: c.name,
    label: `${formatClassLabel(c)} — AY ${c.academic_year}`,
  }));

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Edit ${batch.name}`}
        description={`${batch.subjects?.name ?? "Subject"} • ${batch.class_grade}`}
        actions={
          <Link
            href={`/batches/${batch.id}`}
            className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg text-sm font-medium bg-surface border border-border-strong text-foreground hover:bg-surface-muted transition-colors"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Back to Batch</span>
          </Link>
        }
      />

      <div className="max-w-2xl">
        <Card>
          <CardContent className="p-6">
            <BatchForm
              mode="edit"
              batchId={batch.id}
              classOptions={classOptions}
              defaultValues={{
                name: batch.name,
                classGrade: batch.class_grade,
                classId: batch.class_id ?? "",
                subjectName: batch.subjects?.name ?? "",
                daysOfWeek: batch.days_of_week,
                startTime: batch.start_time.slice(0, 5),
                endTime: batch.end_time.slice(0, 5),
                room: batch.room ?? "",
                capacity: batch.capacity !== null ? String(batch.capacity) : "",
                status: batch.status,
              }}
            />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
