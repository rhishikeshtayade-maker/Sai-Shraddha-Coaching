import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { requireAdminWithInstitute } from "@/lib/auth/session";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { ClassForm } from "@/components/classes/class-form";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Create Class",
};

export default async function NewClassPage() {
  const ctx = await requireAdminWithInstitute();

  return (
    <div className="space-y-6">
      <PageHeader
        title="Create New Class"
        description="Create an academic class (e.g. Class 8, Class 10) with an education board and academic year."
        actions={
          <Link
            href="/admin/classes"
            className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg text-sm font-medium bg-surface border border-border-strong text-foreground hover:bg-surface-muted transition-colors"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Back to Classes</span>
          </Link>
        }
      />

      <div className="max-w-2xl">
        <Card>
          <CardContent className="p-6">
            <ClassForm
              mode="create"
              defaultAcademicYear={ctx.institute.academic_year}
            />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
