import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { requireAdminWithInstitute } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { StudentForm } from "@/components/students/student-form";
import type { Student } from "@/types/database";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Edit Student",
};

interface EditStudentPageProps {
  params: Promise<{ id: string }>;
}

export default async function EditStudentPage({
  params,
}: EditStudentPageProps) {
  const ctx = await requireAdminWithInstitute();
  const supabase = await createClient();
  const { id } = await params;

  const { data: studentData, error } = await supabase
    .from("students")
    .select("*")
    .eq("id", id)
    .eq("institute_id", ctx.institute.id)
    .is("deleted_at", null)
    .single();

  if (error || !studentData) {
    notFound();
  }

  const student = studentData as Student;

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Edit ${student.full_name}`}
        description={`Student ID: ${student.student_code}`}
        actions={
          <Link
            href={`/students/${student.id}`}
            className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg text-sm font-medium bg-surface border border-border-strong text-foreground hover:bg-surface-muted transition-colors"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Back to Profile</span>
          </Link>
        }
      />

      <div className="max-w-3xl">
        <Card>
          <CardContent className="p-6">
            <StudentForm
              mode="edit"
              studentId={student.id}
              defaultValues={{
                fullName: student.full_name,
                classGrade: student.class_grade,
                school: student.school ?? "",
                studentPhone: student.student_phone ?? "",
                parentName: student.parent_name,
                parentPhone: student.parent_phone,
                parentEmail: student.parent_email ?? "",
                address: student.address ?? "",
                admissionDate: student.admission_date,
                photoUrl: student.photo_url ?? "",
                notes: student.notes ?? "",
                status: student.status,
              }}
            />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
