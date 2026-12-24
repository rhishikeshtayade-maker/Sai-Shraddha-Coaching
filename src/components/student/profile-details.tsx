import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { formatDateIST } from "@/lib/date-format";
import type { Institute, Student } from "@/types/database";

interface StudentProfileDetailsProps {
  student: Student;
  institute: Institute;
  email: string;
}

const STATUS_BADGE: Record<
  Student["status"],
  { label: string; variant: "success" | "warning" | "default" }
> = {
  active: { label: "Active", variant: "success" },
  inactive: { label: "Inactive", variant: "warning" },
  archived: { label: "Archived", variant: "default" },
};

function displayValue(value: string | null | undefined): string {
  const trimmed = value?.trim();
  return trimmed ? trimmed : "Not added yet";
}

export function StudentProfileDetails({
  student,
  institute,
  email,
}: StudentProfileDetailsProps) {
  const statusInfo = STATUS_BADGE[student.status];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2">
          <div>
            <CardTitle className="text-base">Student Details</CardTitle>
            <CardDescription>
              Your enrollment &amp; institute details
            </CardDescription>
          </div>
          <Badge variant={statusInfo.variant}>{statusInfo.label}</Badge>
        </CardHeader>
        <CardContent>
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-3 text-sm">
            <div>
              <dt className="text-xs text-foreground-muted">Full Name</dt>
              <dd className="font-semibold text-foreground mt-0.5">
                {displayValue(student.full_name)}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-foreground-muted">Student Code</dt>
              <dd className="font-mono font-semibold text-forest mt-0.5">
                {displayValue(student.student_code)}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-foreground-muted">Class / Grade</dt>
              <dd className="font-medium text-foreground mt-0.5">
                {displayValue(student.class_grade)}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-foreground-muted">Academic Year</dt>
              <dd className="text-foreground mt-0.5">
                {displayValue(institute.academic_year)}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-foreground-muted">Institute</dt>
              <dd className="text-foreground mt-0.5">
                {displayValue(institute.name)}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-foreground-muted">School</dt>
              <dd className="text-foreground mt-0.5">
                {displayValue(student.school)}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-foreground-muted">Admission Date</dt>
              <dd className="text-foreground mt-0.5">
                {formatDateIST(student.admission_date)}
              </dd>
            </div>
          </dl>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Contact Information</CardTitle>
          <CardDescription>
            Your account &amp; parent contact on file
          </CardDescription>
        </CardHeader>
        <CardContent>
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-3 text-sm">
            <div>
              <dt className="text-xs text-foreground-muted">Phone Number</dt>
              <dd className="font-mono text-xs sm:text-sm text-foreground mt-0.5">
                {displayValue(student.student_phone)}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-foreground-muted">Email</dt>
              <dd className="text-foreground mt-0.5 break-all">
                {displayValue(email)}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-foreground-muted">Parent Name</dt>
              <dd className="font-medium text-foreground mt-0.5">
                {displayValue(student.parent_name)}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-foreground-muted">Parent Phone</dt>
              <dd className="font-mono text-xs sm:text-sm text-foreground mt-0.5">
                {displayValue(student.parent_phone)}
              </dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-xs text-foreground-muted">Parent Email</dt>
              <dd className="text-foreground mt-0.5 break-all">
                {displayValue(student.parent_email)}
              </dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-xs text-foreground-muted">Address</dt>
              <dd className="text-foreground-secondary mt-0.5">
                {displayValue(student.address)}
              </dd>
            </div>
          </dl>
        </CardContent>
      </Card>
    </div>
  );
}
