import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { requireAdminWithInstitute } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { ClassForm } from "@/components/classes/class-form";
import { formatClassLabel } from "@/lib/validations/class";
import type { AcademicClass } from "@/types/database";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Edit Class",
};

interface EditClassPageProps {
  params: Promise<{ id: string }>;
}

export default async function EditClassPage({ params }: EditClassPageProps) {
  const ctx = await requireAdminWithInstitute();
  const supabase = await createClient();
  const { id } = await params;

  const { data, error } = await supabase
    .from("classes")
    .select("*")
    .eq("id", id)
    .eq("institute_id", ctx.institute.id)
    .is("deleted_at", null)
    .single();

  if (error || !data) {
    notFound();
  }

  const cls = data as AcademicClass;

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Edit ${formatClassLabel(cls)}`}
        description={`Academic Year ${cls.academic_year}`}
        actions={
          <Link
            href={`/admin/classes/${cls.id}`}
            className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg text-sm font-medium bg-surface border border-border-strong text-foreground hover:bg-surface-muted transition-colors"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Back to Class</span>
          </Link>
        }
      />

      <div className="max-w-2xl">
        <Card>
          <CardContent className="p-6">
            <ClassForm
              mode="edit"
              classId={cls.id}
              defaultAcademicYear={ctx.institute.academic_year}
              defaultValues={{
                name: cls.name,
                board: cls.board ?? undefined,
                academicYear: cls.academic_year,
                status: cls.status,
              }}
            />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
