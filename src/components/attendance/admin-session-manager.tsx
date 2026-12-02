"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, XCircle } from "lucide-react";
import { correctAttendanceRecordAction } from "@/lib/actions/attendance";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Alert } from "@/components/ui/alert";
import type { AttendanceStatusValue } from "@/lib/validations/attendance";

export interface AdminAttendanceRecordItem {
  id: string;
  student_id: string;
  student_code: string;
  student_name: string;
  status: AttendanceStatusValue;
}

interface AdminSessionManagerProps {
  sessionId: string;
  records: AdminAttendanceRecordItem[];
}

export function AdminSessionManager({
  sessionId,
  records,
}: AdminSessionManagerProps) {
  const router = useRouter();
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [success, setSuccess] = React.useState<string | null>(null);

  async function handleCorrect(
    studentId: string,
    newStatus: AttendanceStatusValue
  ) {
    setBusyId(studentId);
    setError(null);
    setSuccess(null);

    const result = await correctAttendanceRecordAction({
      sessionId,
      studentId,
      status: newStatus,
      remarks: "",
    });

    setBusyId(null);
    if (!result.success) {
      setError(result.error ?? "Failed to update attendance record.");
      return;
    }

    setSuccess("Attendance corrected and logged to audit trail.");
    router.refresh();
  }

  return (
    <div className="space-y-6">
      {error && <Alert variant="error">{error}</Alert>}
      {success && <Alert variant="success">{success}</Alert>}

      {/* Student Attendance & Corrections */}
      <Card>
        <CardHeader>
          <CardTitle>Student Attendance ({records.length})</CardTitle>
          <CardDescription>
            Authorized admins can correct individual student statuses (all corrections are audited)
          </CardDescription>
        </CardHeader>
        <CardContent className="p-0 divide-y divide-border">
          {records.map((rec) => (
            <div
              key={rec.id}
              className="p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
            >
              <div>
                <p className="text-sm font-semibold text-foreground">
                  {rec.student_name}
                </p>
                <p className="font-mono text-xs text-foreground-muted">
                  {rec.student_code}
                </p>
              </div>

              <div className="flex items-center gap-2">
                <Badge
                  variant={rec.status === "present" ? "success" : "danger"}
                >
                  {rec.status === "present" ? "Present" : "Absent"}
                </Badge>

                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={busyId === rec.student_id || rec.status === "present"}
                  isLoading={busyId === rec.student_id}
                  onClick={() => handleCorrect(rec.student_id, "present")}
                >
                  <CheckCircle2 className="h-3.5 w-3.5 text-success" />
                  <span>Mark Present</span>
                </Button>

                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={busyId === rec.student_id || rec.status === "absent"}
                  isLoading={busyId === rec.student_id}
                  onClick={() => handleCorrect(rec.student_id, "absent")}
                >
                  <XCircle className="h-3.5 w-3.5 text-danger" />
                  <span>Mark Absent</span>
                </Button>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
