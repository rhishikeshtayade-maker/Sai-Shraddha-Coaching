"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  XCircle,
  Search,
  Send,
  Users,
  Calendar,
} from "lucide-react";
import {
  submitBatchAttendanceAction,
  type SubmitAttendanceResultData,
} from "@/lib/actions/attendance";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Alert } from "@/components/ui/alert";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { StudentAvatar } from "@/components/student/student-avatar";
import type { AttendanceStatusValue } from "@/lib/validations/attendance";

export interface AttendanceRosterStudent {
  id: string;
  student_code: string;
  full_name: string;
  photo_url: string | null;
  has_parent_contact: boolean;
}

export interface ExistingSessionSummary {
  id: string;
  attendance_date: string;
  submitted_at: string;
  status: string;
  records: {
    student_id: string;
    status: AttendanceStatusValue;
  }[];
}

interface AttendanceMarkerProps {
  batchId: string;
  batchName: string;
  selectedDate: string;
  roster: AttendanceRosterStudent[];
  existingSession: ExistingSessionSummary | null;
  basePath: string;
}

export function AttendanceMarker({
  batchId,
  batchName,
  selectedDate,
  roster,
  existingSession,
  basePath,
}: AttendanceMarkerProps) {
  const router = useRouter();
  const [search, setSearch] = React.useState("");
  const [statuses, setStatuses] = React.useState<
    Record<string, AttendanceStatusValue>
  >({});
  const [confirmOpen, setConfirmOpen] = React.useState(false);
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [submittedResult, setSubmittedResult] =
    React.useState<SubmitAttendanceResultData | null>(null);

  const filteredRoster = roster.filter((s) => {
    if (!search.trim()) return true;
    const needle = search.toLowerCase();
    return (
      s.full_name.toLowerCase().includes(needle) ||
      s.student_code.toLowerCase().includes(needle)
    );
  });

  const totalCount = roster.length;
  const presentCount = roster.filter((s) => statuses[s.id] === "present").length;
  const absentCount = roster.filter((s) => statuses[s.id] === "absent").length;
  const unmarkedCount = totalCount - presentCount - absentCount;
  const allMarked = totalCount > 0 && unmarkedCount === 0;

  function markAll(status: AttendanceStatusValue) {
    const next: Record<string, AttendanceStatusValue> = {};
    for (const s of roster) {
      next[s.id] = status;
    }
    setStatuses(next);
  }

  function setStudentStatus(studentId: string, status: AttendanceStatusValue) {
    setStatuses((prev) => ({ ...prev, [studentId]: status }));
  }

  function handleDateChange(newDate: string) {
    if (!newDate) return;
    setSubmittedResult(null);
    setStatuses({});
    setError(null);
    const separator = basePath.includes("?") ? "&" : "?";
    router.push(`${basePath}${separator}date=${encodeURIComponent(newDate)}`);
  }

  async function handleConfirmSubmit() {
    setIsSubmitting(true);
    setError(null);

    const records = roster.map((s) => ({
      studentId: s.id,
      status: statuses[s.id],
    }));

    const result = await submitBatchAttendanceAction({
      batchId,
      attendanceDate: selectedDate,
      records,
    });

    setIsSubmitting(false);
    setConfirmOpen(false);

    if (!result.success || !result.data) {
      setError(result.error ?? "Failed to submit attendance.");
      return;
    }

    setSubmittedResult(result.data);
    router.refresh();
  }

  // Show post-submission summary
  if (submittedResult) {
    return (
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-5 w-5 text-success" aria-hidden="true" />
            <CardTitle>Attendance Submitted Successfully</CardTitle>
          </div>
          <CardDescription>
            {batchName} • {selectedDate}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="grid grid-cols-3 gap-3">
            <div className="p-3 rounded-lg bg-surface-muted border border-border text-center">
              <p className="text-xs text-foreground-muted">Total</p>
              <p className="text-xl font-bold text-foreground tabular-nums">
                {submittedResult.totalStudents}
              </p>
            </div>
            <div className="p-3 rounded-lg bg-success-soft border border-sage-border text-center">
              <p className="text-xs text-success font-medium">Present</p>
              <p className="text-xl font-bold text-success tabular-nums">
                {submittedResult.presentCount}
              </p>
            </div>
            <div className="p-3 rounded-lg bg-danger-soft border border-danger/20 text-center">
              <p className="text-xs text-danger font-medium">Absent</p>
              <p className="text-xl font-bold text-danger tabular-nums">
                {submittedResult.absentCount}
              </p>
            </div>
          </div>

          <Alert variant="success">
            Attendance has been saved to the database and is now visible in the
            Admin and Student portals.
          </Alert>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-5">
      {/* Date Selector */}
      <Card>
        <CardContent className="p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-center gap-2 text-sm font-medium text-foreground">
            <Calendar className="h-4 w-4 text-forest" aria-hidden="true" />
            <span>Attendance Date</span>
          </div>
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => handleDateChange(e.target.value)}
            aria-label="Attendance date"
            className="h-10 px-3 rounded-lg bg-surface text-sm text-foreground border border-border-strong focus:outline-none focus:ring-2 focus:ring-forest/20 focus:border-forest"
          />
        </CardContent>
      </Card>

      {error && <Alert variant="error">{error}</Alert>}

      {/* Existing Session Guard */}
      {existingSession ? (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-2">
            <div>
              <CardTitle>Attendance Already Submitted</CardTitle>
              <CardDescription>
                Submitted on{" "}
                {new Date(existingSession.submitted_at).toLocaleString("en-IN", {
                  dateStyle: "medium",
                  timeStyle: "short",
                })}
              </CardDescription>
            </div>
            <Badge variant="success">{existingSession.status}</Badge>
          </CardHeader>
          <CardContent className="space-y-4">
            <Alert variant="info">
              Attendance for <strong>{batchName}</strong> on{" "}
              <strong>{selectedDate}</strong> has already been recorded. Duplicate
              submissions are blocked; an institute admin can make corrections if needed.
            </Alert>

            <div className="divide-y divide-border border border-border rounded-lg">
              {roster.map((s) => {
                const rec = existingSession.records.find(
                  (r) => r.student_id === s.id
                );
                return (
                  <div
                    key={s.id}
                    className="p-3 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <StudentAvatar
                        name={s.full_name}
                        photoUrl={s.photo_url}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-foreground truncate">
                          {s.full_name}
                        </p>
                        <p className="font-mono text-xs text-foreground-muted">
                          {s.student_code}
                        </p>
                      </div>
                    </div>
                    {rec ? (
                      <Badge
                        variant={rec.status === "present" ? "success" : "danger"}
                      >
                        {rec.status === "present" ? "Present" : "Absent"}
                      </Badge>
                    ) : (
                      <Badge variant="default">Not in session</Badge>
                    )}
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>
      ) : roster.length === 0 ? (
        <Card>
          <CardContent className="p-6 text-center text-sm text-foreground-muted">
            No active students are enrolled in this batch yet.
          </CardContent>
        </Card>
      ) : (
        <>
          {/* Controls & Live Counts */}
          <Card>
            <CardContent className="p-4 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="relative flex-1">
                  <Search
                    className="h-4 w-4 text-foreground-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search student name or ID..."
                    aria-label="Search roster"
                    className="w-full h-10 pl-9 pr-3 rounded-lg bg-surface text-sm text-foreground placeholder:text-foreground-muted border border-border-strong focus:outline-none focus:ring-2 focus:ring-forest/20 focus:border-forest"
                  />
                </div>

                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => markAll("present")}
                    className="flex-1 sm:flex-none h-10"
                  >
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                    <span>Mark All Present</span>
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => markAll("absent")}
                    className="flex-1 sm:flex-none h-10 text-danger hover:bg-danger-soft border-danger/30"
                  >
                    <XCircle className="h-4 w-4" aria-hidden="true" />
                    <span>Mark All Absent</span>
                  </Button>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-center">
                <div className="p-2.5 rounded-lg bg-surface-muted border border-border">
                  <p className="text-[11px] text-foreground-muted">Total</p>
                  <p className="text-lg font-bold text-foreground tabular-nums">
                    {totalCount}
                  </p>
                </div>
                <div className="p-2.5 rounded-lg bg-success-soft border border-sage-border">
                  <p className="text-[11px] text-success font-medium">Present</p>
                  <p className="text-lg font-bold text-success tabular-nums">
                    {presentCount}
                  </p>
                </div>
                <div className="p-2.5 rounded-lg bg-danger-soft border border-danger/20">
                  <p className="text-[11px] text-danger font-medium">Absent</p>
                  <p className="text-lg font-bold text-danger tabular-nums">
                    {absentCount}
                  </p>
                </div>
                <div className="p-2.5 rounded-lg bg-surface border border-border">
                  <p className="text-[11px] text-foreground-muted">Unmarked</p>
                  <p className="text-lg font-bold text-foreground-secondary tabular-nums">
                    {unmarkedCount}
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Student Roster */}
          <Card>
            <CardContent className="p-0 divide-y divide-border">
              {filteredRoster.map((student) => {
                const currentStatus = statuses[student.id];
                return (
                  <div
                    key={student.id}
                    className="p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <StudentAvatar
                        name={student.full_name}
                        photoUrl={student.photo_url}
                        size="md"
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-foreground truncate">
                          {student.full_name}
                        </p>
                        <div className="flex flex-wrap items-center gap-2 mt-0.5">
                          <span className="font-mono text-xs text-foreground-muted">
                            {student.student_code}
                          </span>
                          {!student.has_parent_contact && (
                            <Badge variant="warning" className="text-[10px] px-1.5 py-0">
                              No parent phone
                            </Badge>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        aria-pressed={currentStatus === "present"}
                        onClick={() => setStudentStatus(student.id, "present")}
                        className={`h-11 sm:h-9 px-4 rounded-lg text-xs font-semibold border inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                          currentStatus === "present"
                            ? "bg-forest text-white border-forest shadow-xs"
                            : "bg-surface text-foreground-secondary border-border-strong hover:bg-forest-soft"
                        }`}
                      >
                        <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                        <span>Present</span>
                      </button>

                      <button
                        type="button"
                        aria-pressed={currentStatus === "absent"}
                        onClick={() => setStudentStatus(student.id, "absent")}
                        className={`h-11 sm:h-9 px-4 rounded-lg text-xs font-semibold border inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                          currentStatus === "absent"
                            ? "bg-danger text-white border-danger shadow-xs"
                            : "bg-surface text-foreground-secondary border-border-strong hover:bg-danger-soft"
                        }`}
                      >
                        <XCircle className="h-4 w-4" aria-hidden="true" />
                        <span>Absent</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </CardContent>
          </Card>

          {/* Review & Submit Summary */}
          <Card>
            <CardContent className="p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div className="space-y-1 text-xs text-foreground-secondary">
                <p className="text-sm font-semibold text-foreground flex items-center gap-2">
                  <Users className="h-4 w-4 text-forest" aria-hidden="true" />
                  <span>Review Summary</span>
                </p>
                <p>
                  Total: <strong>{totalCount}</strong> • Present:{" "}
                  <strong className="text-success">{presentCount}</strong> • Absent:{" "}
                  <strong className="text-danger">{absentCount}</strong>
                </p>
                {!allMarked && (
                  <p className="text-warning font-medium">
                    Mark Present or Absent for all {unmarkedCount} remaining student(s) before submitting.
                  </p>
                )}
              </div>

              <Button
                type="button"
                size="lg"
                disabled={!allMarked}
                isLoading={isSubmitting}
                onClick={() => setConfirmOpen(true)}
                className="w-full sm:w-auto shrink-0"
              >
                <Send className="h-4 w-4" aria-hidden="true" />
                <span>Submit Attendance</span>
              </Button>
            </CardContent>
          </Card>
        </>
      )}

      <ConfirmDialog
        open={confirmOpen}
        variant="primary"
        title="Confirm attendance submission?"
        description={`Submit attendance for ${batchName} (${selectedDate}): ${presentCount} Present, ${absentCount} Absent for ${totalCount} students.`}
        confirmLabel="Confirm & Submit"
        isLoading={isSubmitting}
        onConfirm={handleConfirmSubmit}
        onCancel={() => setConfirmOpen(false)}
      />
    </div>
  );
}
