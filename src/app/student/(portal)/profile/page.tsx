import type { Metadata } from "next";
import Link from "next/link";
import {
  ClipboardCheck,
  Clock,
  FileSpreadsheet,
  GraduationCap,
  IndianRupee,
  LayoutDashboard,
} from "lucide-react";
import { getStudentPortalData } from "@/lib/student/portal-data";
import { DAY_LABELS, formatTime12h } from "@/lib/validations/batch";
import { PageHeader } from "@/components/ui/page-header";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Alert } from "@/components/ui/alert";
import { StudentAvatar } from "@/components/student/student-avatar";
import { StudentProfileDetails } from "@/components/student/profile-details";
import { PushAlertsToggle } from "@/components/pwa/push-alerts-toggle";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "My Profile",
};

const QUICK_ACTIONS = [
  {
    href: "/student/dashboard",
    label: "Dashboard",
    icon: LayoutDashboard,
  },
  {
    href: "/student/attendance",
    label: "Attendance",
    icon: ClipboardCheck,
  },
  {
    href: "/student/tests",
    label: "Tests",
    icon: FileSpreadsheet,
  },
  {
    href: "/student/fees",
    label: "Fees",
    icon: IndianRupee,
  },
];

export default async function StudentProfilePage() {
  const data = await getStudentPortalData();
  const { student, institute, profile, email, enrolledBatches } = data;
  const displayName = student?.full_name || profile.full_name || "Student";

  return (
    <div className="space-y-5">
      <PageHeader
        title="My Profile"
        description="Your student details, enrolled batches, and contact information"
      />

      {/* Identity Summary Card */}
      <Card className="border-sage-border bg-forest-soft/45">
        <CardContent className="p-5 flex flex-col sm:flex-row sm:items-center gap-4">
          <div className="flex items-center gap-4 min-w-0 flex-1">
            <StudentAvatar
              name={displayName}
              photoUrl={student?.photo_url || profile.avatar_url}
              size="lg"
            />
            <div className="min-w-0">
              <h2 className="text-lg sm:text-xl font-bold text-forest truncate">
                {displayName}
              </h2>
              <p className="text-sm text-foreground-secondary mt-0.5">
                {student
                  ? `${student.student_code} • ${student.class_grade}`
                  : email}
              </p>
              <p className="text-xs text-foreground-muted mt-0.5 truncate">
                {institute.name} • AY {institute.academic_year}
              </p>
            </div>
          </div>
          {student && (
            <Badge
              variant={
                student.status === "active"
                  ? "success"
                  : student.status === "inactive"
                  ? "warning"
                  : "default"
              }
              className="self-start sm:self-center capitalize"
            >
              {student.status}
            </Badge>
          )}
        </CardContent>
      </Card>

      {/* Quick Actions */}
      <div
        aria-label="Student quick actions"
        className="grid grid-cols-2 sm:grid-cols-4 gap-2.5"
      >
        {QUICK_ACTIONS.map((action) => {
          const Icon = action.icon;
          return (
            <Link
              key={action.href}
              href={action.href}
              className="flex flex-col sm:flex-row items-center justify-center gap-2 rounded-xl border border-border bg-surface px-3 py-3 text-xs sm:text-sm font-semibold text-forest hover:bg-forest-soft hover:border-sage-border transition-colors shadow-xs"
            >
              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{action.label}</span>
            </Link>
          );
        })}
      </div>

      <PushAlertsToggle />

      {!student ? (
        <Alert variant="warning" title="Student Record Not Linked">
          No linked student record was found for your account. Contact{" "}
          {institute.name} for assistance.
        </Alert>
      ) : (
        <>
          <StudentProfileDetails
            student={student}
            institute={institute}
            email={email}
          />

          {/* Enrolled Batches */}
          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <GraduationCap
                  className="h-4 w-4 text-forest"
                  aria-hidden="true"
                />
                <span>Enrolled Batches ({enrolledBatches.length})</span>
              </CardTitle>
              <CardDescription>
                Your active classes and weekly schedule
              </CardDescription>
            </CardHeader>
            <CardContent>
              {enrolledBatches.length === 0 ? (
                <p className="text-sm text-foreground-muted">
                  Not enrolled in any batch yet.
                </p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {enrolledBatches.map((batch) => (
                    <Link
                      key={batch.id}
                      href={`/student/batches/${batch.id}`}
                      className="block rounded-xl border border-border bg-background p-4 hover:border-sage-border hover:bg-surface-muted/40 transition-colors"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-foreground truncate">
                            {batch.name}
                          </p>
                          <p className="text-xs text-foreground-muted mt-0.5">
                            {batch.subject_name} • {batch.class_grade}
                          </p>
                        </div>
                        <Badge variant="sage" className="shrink-0">
                          Active
                        </Badge>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 mt-2.5 text-xs text-foreground-secondary">
                        <span className="inline-flex items-center gap-1">
                          <Clock
                            className="h-3.5 w-3.5 text-sage"
                            aria-hidden="true"
                          />
                          {formatTime12h(batch.start_time)} –{" "}
                          {formatTime12h(batch.end_time)}
                        </span>
                        {batch.days_of_week.length > 0 && (
                          <>
                            <span>•</span>
                            <span>
                              {batch.days_of_week
                                .map((d) => DAY_LABELS[d] ?? d)
                                .join(", ")}
                            </span>
                          </>
                        )}
                        {batch.room && (
                          <>
                            <span>•</span>
                            <span>Room {batch.room}</span>
                          </>
                        )}
                      </div>
                    </Link>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
