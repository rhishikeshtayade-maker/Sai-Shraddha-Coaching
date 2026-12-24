"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Bookmark,
  CheckCircle2,
  Clock,
  Play,
  Send,
  ShieldAlert,
} from "lucide-react";
import {
  saveStudentAnswerAction,
  startStudentTestAttemptAction,
  submitStudentTestAttemptAction,
} from "@/lib/actions/tests";
import type { McqOption, OptionKey } from "@/lib/validations/tests";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Alert } from "@/components/ui/alert";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";

export interface StudentExamQuestionItem {
  id: string;
  position: number;
  question_text: string;
  options: McqOption[];
  marks: number;
  negative_marks: number;
  image_path: string | null;
}

export interface StudentSavedAnswerItem {
  question_id: string;
  selected_answer: OptionKey | null;
  marked_for_review: boolean;
}

interface StudentExamRunnerProps {
  testId: string;
  title: string;
  subject: string;
  studentLabel?: string;
  instructions: string | null;
  durationMinutes: number;
  totalQuestions: number;
  totalMarks: number;
  negativeMarkingEnabled: boolean;
  negativeMarks: number;
  maxAttempts: number;
  attemptsUsed: number;
  canStart: boolean;
  availabilityMessage: string | null;
  activeAttempt: {
    id: string;
    expires_at: string;
  } | null;
  questions: StudentExamQuestionItem[];
  savedAnswers: StudentSavedAnswerItem[];
  publishedResult: {
    obtained_marks: number;
    total_marks: number;
    percentage: number;
    result_status: "pass" | "fail";
  } | null;
  hasSubmittedAttempt: boolean;
}

function formatCountdown(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return hrs > 0 ? `${pad(hrs)}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
}

const MAX_VIOLATION_STRIKES = 3;
const VIOLATION_DEBOUNCE_MS = 1500;

function tryEnterFullscreen() {
  if (typeof document === "undefined") return;
  const el = document.documentElement;
  if (document.fullscreenElement) return;
  const req = el.requestFullscreen;
  if (typeof req === "function") {
    Promise.resolve(req.call(el)).catch(() => {
      // Ignore browsers/devices where Fullscreen API is unavailable or denied.
    });
  }
}

export function StudentExamRunner({
  testId,
  title,
  subject,
  studentLabel,
  instructions,
  durationMinutes,
  totalQuestions,
  totalMarks,
  negativeMarkingEnabled,
  negativeMarks,
  maxAttempts,
  attemptsUsed,
  canStart,
  availabilityMessage,
  activeAttempt,
  questions,
  savedAnswers,
  publishedResult,
  hasSubmittedAttempt,
}: StudentExamRunnerProps) {
  const router = useRouter();
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [confirmStart, setConfirmStart] = React.useState(false);
  const [confirmSubmit, setConfirmSubmit] = React.useState(false);
  const [currentIdx, setCurrentIdx] = React.useState(0);
  const autoSubmittedRef = React.useRef(false);

  // Anti-cheat proctoring state (client-side only during active attempts).
  // TODO: Persist violation_count to test_attempts via a future additive migration
  // and display it in TestResultsManager once the column is added to Supabase.
  const [violationCount, setViolationCount] = React.useState(0);
  const [warningModalOpen, setWarningModalOpen] = React.useState(false);
  const [lastViolationReason, setLastViolationReason] = React.useState<string>("");
  const lastViolationAtRef = React.useRef(0);
  const violationCountRef = React.useRef(0);
  const wasFullscreenRef = React.useRef(false);
  const isExamActive = Boolean(activeAttempt && questions.length > 0);

  const [answers, setAnswers] = React.useState<Record<string, OptionKey | null>>(
    () => {
      const init: Record<string, OptionKey | null> = {};
      for (const a of savedAnswers) init[a.question_id] = a.selected_answer;
      return init;
    }
  );
  const [reviewMarks, setReviewMarks] = React.useState<Record<string, boolean>>(
    () => {
      const init: Record<string, boolean> = {};
      for (const a of savedAnswers) init[a.question_id] = a.marked_for_review;
      return init;
    }
  );

  const [remainingMs, setRemainingMs] = React.useState<number>(() => {
    if (!activeAttempt) return 0;
    return Math.max(0, new Date(activeAttempt.expires_at).getTime() - Date.now());
  });

  const handleAutoSubmit = React.useCallback(async () => {
    if (!activeAttempt || autoSubmittedRef.current) return;
    autoSubmittedRef.current = true;
    setBusy(true);
    await submitStudentTestAttemptAction(activeAttempt.id, true);
    setBusy(false);
    router.refresh();
  }, [activeAttempt, router]);

  React.useEffect(() => {
    if (!activeAttempt) return;
    const expiryMs = new Date(activeAttempt.expires_at).getTime();

    const tick = () => {
      const left = Math.max(0, expiryMs - Date.now());
      setRemainingMs(left);
      if (left === 0 && !autoSubmittedRef.current) {
        void handleAutoSubmit();
      }
    };

    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [activeAttempt, handleAutoSubmit]);

  // Anti-cheat: focus, tab-switch, fullscreen-exit, copy/cut/paste, contextmenu & shortcut lock
  React.useEffect(() => {
    if (!isExamActive || !activeAttempt) return;

    function registerViolation(reason: string) {
      if (autoSubmittedRef.current) return;
      const now = Date.now();
      if (now - lastViolationAtRef.current < VIOLATION_DEBOUNCE_MS) {
        return;
      }
      lastViolationAtRef.current = now;

      const nextCount = violationCountRef.current + 1;
      violationCountRef.current = nextCount;
      setViolationCount(nextCount);
      setLastViolationReason(reason);

      if (nextCount >= MAX_VIOLATION_STRIKES) {
        setWarningModalOpen(false);
        setError(
          "Exam auto-submitted after 3 focus/tab-switch violations. Your saved answers have been recorded."
        );
        void handleAutoSubmit();
      } else {
        setWarningModalOpen(true);
      }
    }

    function handleVisibilityChange() {
      if (document.hidden) {
        registerViolation("Tab switch or app backgrounded");
      }
    }

    function handleWindowBlur() {
      registerViolation("Window focus lost or external overlay opened");
    }

    function handleFullscreenChange() {
      const isNowFullscreen = Boolean(document.fullscreenElement);
      if (isNowFullscreen) {
        wasFullscreenRef.current = true;
      } else if (wasFullscreenRef.current) {
        wasFullscreenRef.current = false;
        registerViolation("Exited fullscreen exam mode");
      }
    }

    function blockClipboardOrMenu(e: Event) {
      e.preventDefault();
    }

    function handleKeyDown(e: KeyboardEvent) {
      const key = e.key.toLowerCase();
      const ctrlOrMeta = e.ctrlKey || e.metaKey;
      if (
        e.key === "F12" ||
        (ctrlOrMeta && (key === "c" || key === "u" || key === "x")) ||
        (ctrlOrMeta && e.shiftKey && key === "i")
      ) {
        e.preventDefault();
      }
    }

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("blur", handleWindowBlur);
    document.addEventListener("fullscreenchange", handleFullscreenChange);
    document.addEventListener("copy", blockClipboardOrMenu);
    document.addEventListener("cut", blockClipboardOrMenu);
    document.addEventListener("paste", blockClipboardOrMenu);
    document.addEventListener("contextmenu", blockClipboardOrMenu);
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("blur", handleWindowBlur);
      document.removeEventListener("fullscreenchange", handleFullscreenChange);
      document.removeEventListener("copy", blockClipboardOrMenu);
      document.removeEventListener("cut", blockClipboardOrMenu);
      document.removeEventListener("paste", blockClipboardOrMenu);
      document.removeEventListener("contextmenu", blockClipboardOrMenu);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isExamActive, activeAttempt, handleAutoSubmit]);

  async function handleStartTest() {
    tryEnterFullscreen();
    setBusy(true);
    setError(null);
    const res = await startStudentTestAttemptAction(testId);
    setBusy(false);
    setConfirmStart(false);

    if (!res.success) {
      setError(res.error ?? "Unable to start test.");
      return;
    }
    router.refresh();
  }

  async function handleSelectOption(questionId: string, option: OptionKey) {
    if (!activeAttempt) return;
    const isMarked = Boolean(reviewMarks[questionId]);
    setAnswers((prev) => ({ ...prev, [questionId]: option }));

    const res = await saveStudentAnswerAction({
      attemptId: activeAttempt.id,
      questionId,
      selectedAnswer: option,
      markedForReview: isMarked,
    });

    if (res.success && res.data?.expired) {
      router.refresh();
    } else if (!res.success) {
      setError(res.error ?? "Could not save answer.");
    }
  }

  async function handleClearAnswer(questionId: string) {
    if (!activeAttempt) return;
    const isMarked = Boolean(reviewMarks[questionId]);
    setAnswers((prev) => ({ ...prev, [questionId]: null }));

    const res = await saveStudentAnswerAction({
      attemptId: activeAttempt.id,
      questionId,
      selectedAnswer: null,
      markedForReview: isMarked,
    });

    if (res.success && res.data?.expired) {
      router.refresh();
    } else if (!res.success) {
      setError(res.error ?? "Could not clear answer.");
    }
  }

  async function handleToggleReview(questionId: string) {
    if (!activeAttempt) return;
    const nextMarked = !reviewMarks[questionId];
    const selected = answers[questionId] ?? null;
    setReviewMarks((prev) => ({ ...prev, [questionId]: nextMarked }));

    await saveStudentAnswerAction({
      attemptId: activeAttempt.id,
      questionId,
      selectedAnswer: selected,
      markedForReview: nextMarked,
    });
  }

  async function handleManualSubmit() {
    if (!activeAttempt) return;
    setBusy(true);
    setError(null);
    const res = await submitStudentTestAttemptAction(activeAttempt.id, false);
    setBusy(false);
    setConfirmSubmit(false);

    if (!res.success) {
      setError(res.error ?? "Submission failed.");
      return;
    }
    router.refresh();
  }

  // 1. ACTIVE ATTEMPT RUNNER
  if (activeAttempt && questions.length > 0) {
    const q = questions[currentIdx];
    const answeredCount = questions.filter((item) => Boolean(answers[item.id])).length;
    const isLowTime = remainingMs <= 120_000;

    const watermarkText = (studentLabel || title).trim();

    return (
      <div className="space-y-5 select-none">
        {error && <Alert variant="error">{error}</Alert>}

        {/* Sticky Timer Header (offset below h-14 shell header) */}
        <Card className="sticky top-16 z-20 border-forest/30 shadow-sm">
          <CardContent className="p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-bold text-foreground truncate">{title}</p>
              <div className="flex flex-wrap items-center gap-2 mt-0.5">
                <p className="text-xs text-foreground-muted">
                  Answered {answeredCount} of {questions.length}
                </p>
                {violationCount > 0 && (
                  <Badge variant="warning" className="text-[10px]">
                    <AlertTriangle className="h-3 w-3 mr-1" aria-hidden="true" />
                    Warnings: {violationCount}/{MAX_VIOLATION_STRIKES}
                  </Badge>
                )}
              </div>
            </div>

            <div className="flex items-center gap-3">
              <div
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-mono text-sm font-bold tabular-nums border ${
                  isLowTime
                    ? "bg-danger-soft text-danger border-danger/30"
                    : "bg-forest-soft text-forest border-sage-border"
                }`}
              >
                <Clock className="h-4 w-4" aria-hidden="true" />
                <span>{formatCountdown(remainingMs)}</span>
              </div>

              <Button
                type="button"
                size="sm"
                isLoading={busy}
                onClick={() => setConfirmSubmit(true)}
              >
                <Send className="h-3.5 w-3.5" />
                <span>Submit</span>
              </Button>
            </div>
          </CardContent>
        </Card>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Question Card */}
          <Card className="relative overflow-hidden lg:col-span-8">
            {/* Subtle diagonal watermark to deter photo sharing */}
            <div
              aria-hidden="true"
              className="pointer-events-none select-none absolute inset-0 z-0 overflow-hidden opacity-[0.045]"
            >
              <div className="grid grid-cols-2 gap-12 -rotate-24 scale-125 py-6">
                {Array.from({ length: 8 }).map((_, idx) => (
                  <span
                    key={idx}
                    className="text-sm font-bold tracking-wider text-forest whitespace-nowrap text-center"
                  >
                    {watermarkText}
                  </span>
                ))}
              </div>
            </div>

            <div className="relative z-10">
            <CardHeader className="flex flex-row items-center justify-between gap-2 pb-3">
              <div>
                <CardTitle className="text-base">
                  Question {currentIdx + 1} of {questions.length}
                </CardTitle>
                <CardDescription>
                  {q.marks} mark{q.marks === 1 ? "" : "s"}
                  {negativeMarkingEnabled
                    ? ` • -${q.negative_marks > 0 ? q.negative_marks : negativeMarks} negative`
                    : ""}
                </CardDescription>
              </div>
              <Button
                type="button"
                size="sm"
                variant={reviewMarks[q.id] ? "secondary" : "outline"}
                onClick={() => handleToggleReview(q.id)}
              >
                <Bookmark className="h-3.5 w-3.5" />
                <span>{reviewMarks[q.id] ? "Marked" : "Mark for Review"}</span>
              </Button>
            </CardHeader>
            <CardContent className="space-y-4">
              <p className="text-sm sm:text-base font-medium text-foreground whitespace-pre-wrap leading-relaxed">
                {q.question_text}
              </p>

              {q.image_path && (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={`/api/tests/${testId}/images/signed-url?path=${encodeURIComponent(
                    q.image_path
                  )}`}
                  alt={`Question ${currentIdx + 1} diagram`}
                  className="max-h-72 rounded-xl border border-border bg-white p-2 object-contain"
                />
              )}

              <div className="space-y-2.5 pt-1">
                {q.options.map((opt) => {
                  const selected = answers[q.id] === opt.key;
                  return (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => handleSelectOption(q.id, opt.key)}
                      className={`w-full p-3.5 rounded-xl border text-left flex items-start gap-3 transition-colors cursor-pointer ${
                        selected
                          ? "border-forest bg-forest-soft text-foreground"
                          : "border-border bg-surface hover:bg-surface-muted"
                      }`}
                    >
                      <span
                        className={`h-6 w-6 rounded-full text-xs font-bold flex items-center justify-center shrink-0 border ${
                          selected
                            ? "bg-forest text-white border-forest"
                            : "bg-surface-muted text-foreground-secondary border-border-strong"
                        }`}
                      >
                        {opt.key}
                      </span>
                      <span className="text-sm leading-relaxed">{opt.text}</span>
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-border">
                <Button
                  type="button"
                  variant="outline"
                  disabled={currentIdx === 0}
                  onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
                >
                  <ArrowLeft className="h-4 w-4" />
                  <span>Previous</span>
                </Button>
                {answers[q.id] && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => handleClearAnswer(q.id)}
                  >
                    Clear Answer
                  </Button>
                )}
                <Button
                  type="button"
                  disabled={currentIdx === questions.length - 1}
                  onClick={() =>
                    setCurrentIdx((i) => Math.min(questions.length - 1, i + 1))
                  }
                >
                  <span>Next</span>
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </div>
            </CardContent>
            </div>
          </Card>

          {/* Question Palette */}
          <Card className="lg:col-span-4 h-fit">
            <CardHeader className="pb-3">
              <CardTitle className="text-sm">Question Palette</CardTitle>
              <CardDescription>Tap a number to jump</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-5 gap-2">
                {questions.map((item, idx) => {
                  const isCurrent = idx === currentIdx;
                  const isAnswered = Boolean(answers[item.id]);
                  const isMarked = Boolean(reviewMarks[item.id]);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setCurrentIdx(idx)}
                      className={`h-9 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                        isCurrent
                          ? "ring-2 ring-forest border-forest"
                          : "border-border"
                      } ${
                        isMarked
                          ? "bg-gold-soft text-warning border-gold-border"
                          : isAnswered
                          ? "bg-forest text-white border-forest"
                          : "bg-surface text-foreground-secondary"
                      }`}
                    >
                      {idx + 1}
                    </button>
                  );
                })}
              </div>
              <div className="flex flex-wrap gap-3 text-[11px] text-foreground-muted pt-2 border-t border-border">
                <span className="flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded-full bg-forest" /> Answered
                </span>
                <span className="flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded-full bg-gold" /> Review
                </span>
                <span className="flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded-full border border-border-strong bg-surface" /> Unanswered
                </span>
              </div>
            </CardContent>
          </Card>
        </div>

        <ConfirmDialog
          open={confirmSubmit}
          variant="primary"
          title="Submit test now?"
          description={`You have answered ${answeredCount} of ${questions.length} question(s). Once submitted, answers cannot be changed.`}
          confirmLabel="Confirm & Submit"
          isLoading={busy}
          onConfirm={handleManualSubmit}
          onCancel={() => setConfirmSubmit(false)}
        />

        {/* Blocking Anti-Cheat Warning Modal (Strikes 1 & 2) */}
        {warningModalOpen && (
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="anti-cheat-warning-title"
            className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/60 backdrop-blur-[2px] p-4"
          >
            <div className="w-full max-w-md rounded-2xl border border-danger/30 bg-surface p-6 shadow-2xl space-y-4">
              <div className="flex items-start gap-3">
                <div className="h-10 w-10 rounded-full bg-danger-soft text-danger flex items-center justify-center shrink-0">
                  <ShieldAlert className="h-5 w-5" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <h2
                    id="anti-cheat-warning-title"
                    className="text-base font-bold text-foreground"
                  >
                    Exam Warning {violationCount} of {MAX_VIOLATION_STRIKES}
                  </h2>
                  <p className="text-xs font-medium text-danger mt-0.5">
                    {lastViolationReason || "Focus left the exam window"}
                  </p>
                </div>
              </div>

              <p className="text-sm text-foreground-secondary leading-relaxed">
                Leaving the exam window, switching tabs, or using external
                overlays/search tools is prohibited during an active exam. On
                warning {MAX_VIOLATION_STRIKES} of {MAX_VIOLATION_STRIKES}, your
                exam will be submitted automatically with your current saved
                answers.
              </p>

              <Button
                type="button"
                className="w-full"
                onClick={() => {
                  tryEnterFullscreen();
                  setWarningModalOpen(false);
                }}
              >
                Return to Exam
              </Button>
            </div>
          </div>
        )}
      </div>
    );
  }

  // 2. PRE-TEST / POST-SUBMISSION VIEW
  return (
    <div className="space-y-5">
      {error && <Alert variant="error">{error}</Alert>}

      {publishedResult && (
        <Card className="border-sage-border bg-success-soft/40">
          <CardHeader>
            <div className="flex items-center justify-between gap-2">
              <CardTitle className="flex items-center gap-2 text-base">
                <CheckCircle2 className="h-5 w-5 text-success" />
                <span>Published Result</span>
              </CardTitle>
              <Badge
                variant={
                  publishedResult.result_status === "pass" ? "success" : "danger"
                }
              >
                {publishedResult.result_status.toUpperCase()}
              </Badge>
            </div>
          </CardHeader>
          <CardContent className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="p-3 rounded-lg bg-surface border border-border text-center">
              <p className="text-xs text-foreground-muted">Marks Obtained</p>
              <p className="text-xl font-bold tabular-nums">
                {publishedResult.obtained_marks} / {publishedResult.total_marks}
              </p>
            </div>
            <div className="p-3 rounded-lg bg-surface border border-border text-center">
              <p className="text-xs text-foreground-muted">Percentage</p>
              <p className="text-xl font-bold tabular-nums">
                {publishedResult.percentage}%
              </p>
            </div>
            <div className="p-3 rounded-lg bg-surface border border-border text-center">
              <p className="text-xs text-foreground-muted">Status</p>
              <p className="text-xl font-bold uppercase">
                {publishedResult.result_status}
              </p>
            </div>
          </CardContent>
        </Card>
      )}

      {hasSubmittedAttempt && !publishedResult && (
        <Alert variant="info" title="Attempt Submitted">
          Your test has been submitted and graded. Results will be visible here once reviewed and published by your teacher.
        </Alert>
      )}

      <Card>
        <CardHeader>
          <CardTitle>{title}</CardTitle>
          <CardDescription>{subject}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-3 rounded-lg bg-surface-muted/50 border border-border">
              <p className="text-xs text-foreground-muted">Duration</p>
              <p className="text-sm font-bold mt-0.5">{durationMinutes} mins</p>
            </div>
            <div className="p-3 rounded-lg bg-surface-muted/50 border border-border">
              <p className="text-xs text-foreground-muted">Questions</p>
              <p className="text-sm font-bold mt-0.5">{totalQuestions} MCQs</p>
            </div>
            <div className="p-3 rounded-lg bg-surface-muted/50 border border-border">
              <p className="text-xs text-foreground-muted">Total Marks</p>
              <p className="text-sm font-bold mt-0.5">{totalMarks}</p>
            </div>
            <div className="p-3 rounded-lg bg-surface-muted/50 border border-border">
              <p className="text-xs text-foreground-muted">Attempts</p>
              <p className="text-sm font-bold mt-0.5">
                {attemptsUsed} / {maxAttempts}
              </p>
            </div>
          </div>

          {instructions && (
            <div className="p-3.5 rounded-lg border border-border bg-surface-muted/30 space-y-1">
              <p className="text-xs font-semibold text-foreground">Instructions</p>
              <p className="text-xs text-foreground-secondary whitespace-pre-wrap">
                {instructions}
              </p>
            </div>
          )}

          {availabilityMessage && (
            <Alert variant="warning">{availabilityMessage}</Alert>
          )}

          {canStart && (
            <div className="flex justify-end pt-2">
              <Button
                type="button"
                size="lg"
                isLoading={busy}
                onClick={() => setConfirmStart(true)}
              >
                <Play className="h-4 w-4" />
                <span>Start Test</span>
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      <ConfirmDialog
        open={confirmStart}
        variant="primary"
        title="Start online test?"
        description={`Once you start, the ${durationMinutes}-minute server timer begins immediately and will auto-submit when time expires.`}
        confirmLabel="Begin Test"
        isLoading={busy}
        onConfirm={handleStartTest}
        onCancel={() => setConfirmStart(false)}
      />
    </div>
  );
}
