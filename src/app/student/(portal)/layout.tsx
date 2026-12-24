import { getStudentPortalData } from "@/lib/student/portal-data";
import { StudentShell } from "@/components/student/student-shell";

export const dynamic = "force-dynamic";

export default async function StudentPortalLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const data = await getStudentPortalData();
  const displayName =
    data.student?.full_name || data.profile.full_name || "Student";

  return (
    <StudentShell
      studentName={displayName}
      studentCode={data.student?.student_code}
      photoUrl={data.student?.photo_url || data.profile.avatar_url}
      email={data.email}
      institute={data.institute}
    >
      {children}
    </StudentShell>
  );
}
