import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { requireAdminWithInstitute } from "@/lib/auth/session";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { StudentForm } from "@/components/students/student-form";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Add Student",
};

export default async function NewStudentPage() {
  await requireAdminWithInstitute();

  return (
    <div className="space-y-6">
      <PageHeader
        title="Add New Student"
        description="Register a student and link their parent or guardian contact details."
        actions={
          <Link
            href="/students"
            className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg text-sm font-medium bg-surface border border-border-strong text-foreground hover:bg-surface-muted transition-colors"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Back to Students</span>
          </Link>
        }
      />

      <div className="max-w-3xl">
        <Card>
          <CardContent className="p-6">
            <StudentForm mode="create" />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
