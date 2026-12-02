import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { getStudentPortalData } from "@/lib/student/portal-data";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { Alert } from "@/components/ui/alert";
import { StudentAvatar } from "@/components/student/student-avatar";
import { StudentProfileDetails } from "@/components/student/profile-details";

export const instant = false;

export const metadata: Metadata = {
  title: "My Profile",
};

export default async function StudentProfilePage() {
  const data = await getStudentPortalData();
  const { student, institute, profile, email } = data;
  const displayName = student?.full_name || profile.full_name || "Student";

  return (
    <div className="space-y-6">
      <PageHeader
        title="My Profile"
        description="Your student profile, academic enrollment, and contact details"
        actions={
          <Link
            href="/student/dashboard"
            className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg text-sm font-medium bg-surface border border-border-strong text-foreground hover:bg-surface-muted transition-colors"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Back to Dashboard</span>
          </Link>
        }
      />

      <Card>
        <CardContent className="p-5 flex items-center gap-4">
          <StudentAvatar
            name={displayName}
            photoUrl={student?.photo_url || profile.avatar_url}
            size="lg"
          />
          <div>
            <h2 className="text-lg font-bold text-foreground">{displayName}</h2>
            <p className="text-sm text-foreground-muted">
              {student
                ? `${student.student_code} • ${student.class_grade} • ${institute.name}`
                : `${institute.name} • ${email}`}
            </p>
          </div>
        </CardContent>
      </Card>

      {!student ? (
        <Alert variant="warning" title="Student Record Not Linked">
          No linked student record was found for your account. Contact{" "}
          {institute.name} for assistance.
        </Alert>
      ) : (
        <StudentProfileDetails
          student={student}
          institute={institute}
          email={email}
        />
      )}
    </div>
  );
}
