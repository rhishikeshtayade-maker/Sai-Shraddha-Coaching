"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  Download,
  FileSpreadsheet,
  KeyRound,
  Save,
  Send,
  Trash2,
  Upload,
} from "lucide-react";
import {
  adjustStudentResultAction,
  correctQuestionAnswerKeyAction,
  deleteDraftTestAction,
  publishTestResultsAction,
  saveOfflineExamMarksAction,
  scheduleOrPublishTestAction,
} from "@/lib/actions/tests";
import { parseOfflineMarksExcelBuffer } from "@/lib/tests/excel-questions";
import type { OptionKey, TestStatus, TestType } from "@/lib/validations/tests";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Alert } from "@/components/ui/alert";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";

export interface TestResultRowItem {
  id: string;
  student_id: string;
  student_code: string;
  student_name: string;
  obtained_marks: number;
  total_marks: number;
  percentage: number;
  result_status: "pass" | "fail";
  remarks: string | null;
  adjustment_reason: string | null;
  published_at: string | null;
}

export interface TestAnswerKeyQuestionItem {
  id: string;
  position: number;
  question_text: string;
  correct_answer: OptionKey;
  marks: number;
  explanation: string | null;
  image_path: string | null;
}

export interface OfflineStudentRosterItem {
  student_id: string;
  student_code: string;
  full_name: string;
  existing_marks: number | null;
  existing_remarks: string;
}

interface TestResultsManagerProps {
  testId: string;
  testType: TestType;
  status: TestStatus;
  totalMarks: number;
  passingMarks: number;
  resultPublishedAt: string | null;
  results: TestResultRowItem[];
  questions: TestAnswerKeyQuestionItem[];
  offlineRoster: OfflineStudentRosterItem[];
  basePath: "/teacher/tests" | "/admin/tests";
}

export function TestResultsManager({
  testId,
  testType,
  status,
  totalMarks,
  passingMarks,
  resultPublishedAt,
  results,
  questions,
  offlineRoster,
  basePath,
}: TestResultsManagerProps) {
  const router = useRouter();
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [success, setSuccess] = React.useState<string | null>(null);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = React.useState(false);

  // Answer-key correction state
  const [correctingId, setCorrectingId] = React.useState<string | null>(null);
  const [nextCorrectKey, setNextCorrectKey] = React.useState<OptionKey>("A");
  const [nextExplanation, setNextExplanation] = React.useState("");
  const [correctionReason, setCorrectionReason] = React.useState("");

  // Result adjustment state
  const [adjustingId, setAdjustingId] = React.useState<string | null>(null);
  const [adjMarks, setAdjMarks] = React.useState<number>(0);
  const [adjReason, setAdjReason] = React.useState("");

  // Offline marks state
  const [offlineMarks, setOfflineMarks] = React.useState<Record<string, string>>(
    () => {
      const init: Record<string, string> = {};
      for (const s of offlineRoster) {
        init[s.student_id] =
          s.existing_marks !== null ? String(s.existing_marks) : "";
      }
      return init;
    }
  );
  const [offlineRemarks, setOfflineRemarks] = React.useState<Record<string, string>>(
    () => {
      const init: Record<string, string> = {};
      for (const s of offlineRoster) {
        init[s.student_id] = s.existing_remarks || "";
      }
      return init;
    }
  );

  const unpublishedCount = results.filter((r) => !r.published_at).length;

  async function handlePublishResults() {
    setBusy(true);
    setError(null);
    setSuccess(null);
    const res = await publishTestResultsAction(testId);
    setBusy(false);
    if (!res.success) {
      setError(res.error ?? "Failed to publish results.");
      return;
    }
    setSuccess("Results published to students.");
    router.refresh();
  }

  async function handleStatusChange(action: "publish" | "complete") {
    setBusy(true);
    setError(null);
    setSuccess(null);
    const res = await scheduleOrPublishTestAction({
      testId,
      action,
      resultPublishMode: "manual",
    });
    setBusy(false);
    if (!res.success) {
      setError(res.error ?? "Failed to update test status.");
      return;
    }
    setSuccess(
      action === "publish" ? "Test published." : "Test marked as completed."
    );
    router.refresh();
  }

  async function handleDeleteDraft() {
    setBusy(true);
    setError(null);
    const res = await deleteDraftTestAction(testId);
    setBusy(false);
    setConfirmDeleteOpen(false);
    if (!res.success) {
      setError(res.error ?? "Failed to delete draft.");
      return;
    }
    router.push(basePath);
    router.refresh();
  }

  async function handleSaveAnswerKeyCorrection(qId: string) {
    setBusy(true);
    setError(null);
    setSuccess(null);
    const res = await correctQuestionAnswerKeyAction({
      testId,
      questionId: qId,
      correctAnswer: nextCorrectKey,
      explanation: nextExplanation,
      reason: correctionReason,
    });
    setBusy(false);
    if (!res.success) {
      setError(res.error ?? "Failed to update answer key.");
      return;
    }
    setCorrectingId(null);
    setCorrectionReason("");
    setSuccess(
      `Answer key updated and ${res.data?.recalculated ?? 0} attempt(s) recalculated.`
    );
    router.refresh();
  }

  async function handleSaveResultAdjustment(resultId: string) {
    setBusy(true);
    setError(null);
    setSuccess(null);
    const res = await adjustStudentResultAction({
      testId,
      resultId,
      obtainedMarks: adjMarks,
      reason: adjReason,
    });
    setBusy(false);
    if (!res.success) {
      setError(res.error ?? "Failed to adjust result.");
      return;
    }
    setAdjustingId(null);
    setAdjReason("");
    setSuccess("Student marks adjusted and logged to audit trail.");
    router.refresh();
  }

  async function handleOfflineExcelUpload(file: File) {
    setError(null);
    setSuccess(null);
    const buf = await file.arrayBuffer();
    const parsed = await parseOfflineMarksExcelBuffer(buf, totalMarks);
    if (parsed.errors.length > 0) {
      setError(parsed.errors.join(" "));
      return;
    }

    const byCode = new Map(
      offlineRoster.map((s) => [s.student_code.toLowerCase(), s])
    );
    const nextMarks = { ...offlineMarks };
    const nextRemarks = { ...offlineRemarks };
    let matched = 0;
    const unknownCodes: string[] = [];

    for (const entry of parsed.entries) {
      const stu = byCode.get(entry.studentCode.toLowerCase());
      if (!stu) {
        unknownCodes.push(entry.studentCode);
        continue;
      }
      nextMarks[stu.student_id] = String(entry.obtainedMarks);
      nextRemarks[stu.student_id] = entry.remarks;
      matched += 1;
    }

    setOfflineMarks(nextMarks);
    setOfflineRemarks(nextRemarks);
    if (unknownCodes.length > 0) {
      setError(
        `Loaded ${matched} student(s), but unknown Student ID(s) were skipped: ${unknownCodes.join(
          ", "
        )}`
      );
    } else {
      setSuccess(
        `Loaded marks for ${matched} student(s). Review below and click Save Marks.`
      );
    }
  }

  async function handleSaveOfflineMarks(publishNow: boolean) {
    setError(null);
    setSuccess(null);
    const entries: { studentId: string; obtainedMarks: number; remarks: string }[] =
      [];

    for (const stu of offlineRoster) {
      const raw = (offlineMarks[stu.student_id] ?? "").trim();
      if (raw === "") continue;
      const num = Number(raw);
      if (Number.isNaN(num) || num < 0 || num > totalMarks) {
        setError(
          `Invalid marks for ${stu.full_name} (${stu.student_code}). Must be 0–${totalMarks}.`
        );
        return;
      }
      entries.push({
        studentId: stu.student_id,
        obtainedMarks: num,
        remarks: offlineRemarks[stu.student_id] ?? "",
      });
    }

    if (entries.length === 0) {
      setError("Enter marks for at least one student.");
      return;
    }

    setBusy(true);
    const res = await saveOfflineExamMarksAction({
      testId,
      publishNow,
      entries,
    });
    setBusy(false);

    if (!res.success) {
      setError(res.error ?? "Failed to save offline marks.");
      return;
    }

    setSuccess(
      publishNow
        ? `Saved and published marks for ${res.data?.savedCount ?? 0} student(s).`
        : `Saved draft marks for ${res.data?.savedCount ?? 0} student(s).`
    );
    router.refresh();
  }

  return (
    <div className="space-y-6">
      {error && <Alert variant="error">{error}</Alert>}
      {success && <Alert variant="success">{success}</Alert>}

      {/* Action Bar */}
      <Card>
        <CardContent className="p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <Badge variant={status === "published" ? "success" : "sage"}>
              Status: {status}
            </Badge>
            <Badge variant="default">
              Passing: {passingMarks} / {totalMarks}
            </Badge>
            {resultPublishedAt ? (
              <Badge variant="success">Results Published</Badge>
            ) : (
              <Badge variant="warning">Results Pending Publication</Badge>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {status === "draft" && (
              <>
                <Button
                  type="button"
                  size="sm"
                  isLoading={busy}
                  onClick={() => handleStatusChange("publish")}
                >
                  <Send className="h-3.5 w-3.5" />
                  <span>Publish Test</span>
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  isLoading={busy}
                  onClick={() => setConfirmDeleteOpen(true)}
                >
                  <Trash2 className="h-3.5 w-3.5 text-danger" />
                  <span>Delete Draft</span>
                </Button>
              </>
            )}
            {status === "published" && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                isLoading={busy}
                onClick={() => handleStatusChange("complete")}
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>Mark Completed</span>
              </Button>
            )}
            {results.length > 0 && unpublishedCount > 0 && (
              <Button
                type="button"
                size="sm"
                isLoading={busy}
                onClick={handlePublishResults}
              >
                <Send className="h-3.5 w-3.5" />
                <span>Publish Results ({unpublishedCount})</span>
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      {/* OFFLINE EXAM MARKS ENTRY */}
      {testType === "offline_exam" && (
        <Card>
          <CardHeader className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <CardTitle>Offline Examination Marks Entry</CardTitle>
              <CardDescription>
                Enter marks manually or import via Excel (Max: {totalMarks}, Passing: {passingMarks})
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <a
                href={`/api/tests/template?type=offline&testId=${testId}`}
                download
                className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg bg-sage-soft text-forest border border-sage-border text-xs font-semibold hover:bg-sage-border/50"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Download Marks Template</span>
              </a>
              <label className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg bg-surface border border-border-strong text-xs font-semibold cursor-pointer hover:bg-surface-muted">
                <Upload className="h-3.5 w-3.5 text-forest" />
                <span>Import Excel (.xlsx)</span>
                <input
                  type="file"
                  accept=".xlsx"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleOfflineExcelUpload(f);
                  }}
                />
              </label>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            {offlineRoster.length === 0 ? (
              <p className="text-sm text-foreground-muted">
                No students actively enrolled in this batch.
              </p>
            ) : (
              <>
                <div className="border border-border rounded-xl divide-y divide-border">
                  {offlineRoster.map((stu) => (
                    <div
                      key={stu.student_id}
                      className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div>
                        <p className="text-sm font-semibold text-foreground">
                          {stu.full_name}
                        </p>
                        <p className="font-mono text-xs text-foreground-muted">
                          {stu.student_code}
                        </p>
                      </div>
                      <div className="flex flex-col sm:flex-row sm:items-center gap-2 w-full sm:w-auto">
                        <input
                          type="number"
                          min={0}
                          max={totalMarks}
                          step="0.5"
                          placeholder={`0–${totalMarks}`}
                          value={offlineMarks[stu.student_id] ?? ""}
                          onChange={(e) =>
                            setOfflineMarks((prev) => ({
                              ...prev,
                              [stu.student_id]: e.target.value,
                            }))
                          }
                          className="w-full sm:w-28 h-9 px-2.5 rounded-lg bg-surface text-sm border border-border-strong tabular-nums"
                        />
                        <input
                          type="text"
                          placeholder="Remarks (optional)"
                          value={offlineRemarks[stu.student_id] ?? ""}
                          onChange={(e) =>
                            setOfflineRemarks((prev) => ({
                              ...prev,
                              [stu.student_id]: e.target.value,
                            }))
                          }
                          className="w-full sm:w-44 h-9 px-2.5 rounded-lg bg-surface text-xs border border-border-strong"
                        />
                      </div>
                    </div>
                  ))}
                </div>

                <div className="flex flex-wrap justify-end gap-2.5">
                  <Button
                    type="button"
                    variant="outline"
                    isLoading={busy}
                    onClick={() => handleSaveOfflineMarks(false)}
                  >
                    <Save className="h-4 w-4" />
                    <span>Save Draft Marks</span>
                  </Button>
                  <Button
                    type="button"
                    isLoading={busy}
                    onClick={() => handleSaveOfflineMarks(true)}
                  >
                    <Send className="h-4 w-4" />
                    <span>Save &amp; Publish Results</span>
                  </Button>
                </div>
              </>
            )}
          </CardContent>
        </Card>
      )}

      {/* STUDENT SUBMISSIONS & RESULTS */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <FileSpreadsheet className="h-4 w-4 text-forest" />
            <span>Student Submissions &amp; Results ({results.length})</span>
          </CardTitle>
          <CardDescription>
            Review graded scores, adjust marks with an audit reason, and publish results to students
          </CardDescription>
        </CardHeader>
        <CardContent className="p-0 divide-y divide-border">
          {results.length === 0 ? (
            <p className="p-6 text-sm text-foreground-muted">
              No student submissions or marks recorded yet.
            </p>
          ) : (
            results.map((r) => (
              <div key={r.id} className="p-4 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-foreground">
                      {r.student_name}
                    </p>
                    <p className="font-mono text-xs text-foreground-muted">
                      {r.student_code}
                    </p>
                    {r.adjustment_reason && (
                      <p className="text-xs text-warning mt-0.5">
                        Adjusted: {r.adjustment_reason}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold tabular-nums">
                      {r.obtained_marks} / {r.total_marks} ({r.percentage}%)
                    </span>
                    <Badge
                      variant={r.result_status === "pass" ? "success" : "danger"}
                    >
                      {r.result_status.toUpperCase()}
                    </Badge>
                    <Badge variant={r.published_at ? "sage" : "warning"}>
                      {r.published_at ? "Published" : "Unpublished"}
                    </Badge>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setAdjustingId(adjustingId === r.id ? null : r.id);
                        setAdjMarks(r.obtained_marks);
                        setAdjReason("");
                      }}
                    >
                      Adjust
                    </Button>
                  </div>
                </div>

                {adjustingId === r.id && (
                  <div className="p-3 rounded-lg bg-surface-muted/60 border border-border flex flex-col sm:flex-row items-end gap-3">
                    <div className="space-y-1">
                      <label className="text-xs font-semibold">New Marks</label>
                      <input
                        type="number"
                        step="0.5"
                        value={adjMarks}
                        onChange={(e) => setAdjMarks(Number(e.target.value))}
                        className="w-28 h-9 px-2.5 rounded border border-border-strong bg-surface text-sm"
                      />
                    </div>
                    <div className="flex-1 w-full space-y-1">
                      <label className="text-xs font-semibold">
                        Audit Reason *
                      </label>
                      <input
                        type="text"
                        value={adjReason}
                        onChange={(e) => setAdjReason(e.target.value)}
                        placeholder="Reason for marks adjustment..."
                        className="w-full h-9 px-2.5 rounded border border-border-strong bg-surface text-sm"
                      />
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      isLoading={busy}
                      onClick={() => handleSaveResultAdjustment(r.id)}
                    >
                      Save Adjustment
                    </Button>
                  </div>
                )}
              </div>
            ))
          )}
        </CardContent>
      </Card>

      {/* ANSWER-KEY REVIEW & CONTROLLED CORRECTION (ONLINE MCQ) */}
      {testType === "online_mcq" && questions.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-forest" />
              <span>Answer-Key Review &amp; Controlled Corrections ({questions.length})</span>
            </CardTitle>
            <CardDescription>
              Correcting an answer key automatically recalculates all submitted student scores and records an audit log
            </CardDescription>
          </CardHeader>
          <CardContent className="p-0 divide-y divide-border">
            {questions.map((q) => (
              <div key={q.id} className="p-4 space-y-2">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                  <div className="space-y-1">
                    <p className="text-sm font-semibold text-foreground">
                      Q{q.position}. {q.question_text}
                    </p>
                    {q.image_path && (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img
                        src={`/api/tests/${testId}/images/signed-url?path=${encodeURIComponent(
                          q.image_path
                        )}`}
                        alt={`Question ${q.position}`}
                        className="max-h-36 rounded border border-border bg-white p-1 object-contain"
                      />
                    )}
                    <p className="text-xs text-success font-medium">
                      Saved Answer Key: Option {q.correct_answer} • {q.marks} marks
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setCorrectingId(correctingId === q.id ? null : q.id);
                      setNextCorrectKey(q.correct_answer);
                      setNextExplanation(q.explanation ?? "");
                      setCorrectionReason("");
                    }}
                  >
                    Correct Key
                  </Button>
                </div>

                {correctingId === q.id && (
                  <div className="p-3 rounded-lg bg-surface-muted/60 border border-border space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="text-xs font-semibold block mb-1">
                          New Correct Option
                        </label>
                        <select
                          value={nextCorrectKey}
                          onChange={(e) =>
                            setNextCorrectKey(e.target.value as OptionKey)
                          }
                          className="w-full h-9 px-2.5 rounded border border-border-strong bg-surface text-sm"
                        >
                          <option value="A">Option A</option>
                          <option value="B">Option B</option>
                          <option value="C">Option C</option>
                          <option value="D">Option D</option>
                        </select>
                      </div>
                      <div className="sm:col-span-2">
                        <label className="text-xs font-semibold block mb-1">
                          Audit Reason *
                        </label>
                        <input
                          type="text"
                          value={correctionReason}
                          onChange={(e) => setCorrectionReason(e.target.value)}
                          placeholder="e.g., Disputed Q3 key corrected after review"
                          className="w-full h-9 px-2.5 rounded border border-border-strong bg-surface text-sm"
                        />
                      </div>
                    </div>
                    <div className="flex justify-end">
                      <Button
                        type="button"
                        size="sm"
                        isLoading={busy}
                        onClick={() => handleSaveAnswerKeyCorrection(q.id)}
                      >
                        Update Key &amp; Recalculate Results
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      <ConfirmDialog
        open={confirmDeleteOpen}
        variant="danger"
        title="Delete draft test?"
        description="This will remove the draft test and its questions. This action cannot be undone."
        confirmLabel="Delete Draft"
        isLoading={busy}
        onConfirm={handleDeleteDraft}
        onCancel={() => setConfirmDeleteOpen(false)}
      />
    </div>
  );
}
