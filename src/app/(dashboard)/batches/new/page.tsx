import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { requireAdminWithInstitute } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { BatchForm, type ClassSelectOption } from "@/components/batches/batch-form";
import { formatClassLabel } from "@/lib/validations/class";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Create Batch",
};

interface NewBatchPageProps {
  searchParams: Promise<{ classId?: string }>;
}

export default async function NewBatchPage({ searchParams }: NewBatchPageProps) {
  const ctx = await requireAdminWithInstitute();
  const supabase = await createClient();
  const params = await searchParams;

  const { data: classRows } = await supabase
    .from("classes")
    .select("id, name, board, section, academic_year")
    .eq("institute_id", ctx.institute.id)
    .eq("status", "active")
    .is("deleted_at", null)
    .order("name", { ascending: true });

  const classOptions: ClassSelectOption[] = (classRows ?? []).map((c) => ({
    id: c.id,
    name: c.name,
    label: `${formatClassLabel(c)} — AY ${c.academic_year}`,
  }));

  const preselectedClass = params.classId
    ? classOptions.find((c) => c.id === params.classId)
    : undefined;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Create New Batch"
        description="Define subject, class timings, days of week, and optional capacity."
        actions={
          <Link
            href={preselectedClass ? `/admin/classes/${preselectedClass.id}` : "/batches"}
            className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg text-sm font-medium bg-surface border border-border-strong text-foreground hover:bg-surface-muted transition-colors"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>{preselectedClass ? `Back to ${preselectedClass.name}` : "Back to Batches"}</span>
          </Link>
        }
      />

      <div className="max-w-2xl">
        <Card>
          <CardContent className="p-6">
            <BatchForm
              mode="create"
              classOptions={classOptions}
              defaultValues={{
                classId: preselectedClass?.id ?? "",
                classGrade: preselectedClass?.name ?? "",
              }}
            />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
