"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowDown,
  Copy,
  Download,
  Eye,
  FileSpreadsheet,
  FolderArchive,
  ImagePlus,
  Plus,
  Save,
  Send,
  Trash2,
  Upload,
  X,
  AlertTriangle,
  CalendarClock,
} from "lucide-react";
import {
  createTestAction,
  saveTestQuestionsAction,
  scheduleOrPublishTestAction,
  updateTestDetailsAction,
} from "@/lib/actions/tests";
import {
  parseQuestionExcelBuffer,
  type ExcelParseResult,
} from "@/lib/tests/excel-questions";
import {
  extractValidatedImagesFromZip,
  reconcileExcelAndZipImages,
  type ExtractedZipImage,
} from "@/lib/tests/zip-images";
import { validateQuestionImageBytes } from "@/lib/tests/image-security";
import type {
  OptionKey,
  ResultPublishMode,
  TestQuestionInput,
  TestStatus,
  TestType,
} from "@/lib/validations/tests";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Alert } from "@/components/ui/alert";
import { formatClassLabel } from "@/lib/validations/class";

export interface WizardClassOption {
  id: string;
  name: string;
  board: string | null;
  section: string | null;
}

export interface WizardBatchOption {
  id: string;
  name: string;
  class_id: string | null;
  subject_name: string | null;
}

export interface ExistingTestForWizard {
  id: string;
  title: string;
  class_id: string;
  batch_id: string;
  subject: string;
  chapter: string | null;
  description: string | null;
  instructions: string | null;
  test_type: TestType;
  duration_minutes: number;
  total_marks: number;
  passing_marks: number;
  negative_marking_enabled: boolean;
  negative_marks: number;
  max_attempts: number;
  starts_at: string | null;
  ends_at: string | null;
  exam_date: string | null;
  result_publish_mode: ResultPublishMode;
  status: TestStatus;
}

interface TestWizardProps {
  classes: WizardClassOption[];
  batches: WizardBatchOption[];
  existingTest?: ExistingTestForWizard | null;
  initialQuestions?: TestQuestionInput[];
  hasAttempts?: boolean;
  basePath: "/teacher/tests" | "/admin/tests";
}

const SCIENCE_SYMBOLS = [
  "²",
  "³",
  "₀",
  "₁",
  "₂",
  "₃",
  "×",
  "÷",
  "±",
  "→",
  "⇌",
  "Δ",
  "π",
  "√",
  "°",
  "Ω",
  "µ",
];

function toLocalDateTimeInput(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

function createEmptyQuestion(defaultNeg = 0): TestQuestionInput {
  return {
    external_question_id: "",
    question_text: "",
    options: [
      { key: "A", text: "" },
      { key: "B", text: "" },
      { key: "C", text: "" },
      { key: "D", text: "" },
    ],
    correct_answer: "A",
    marks: 4,
    negative_marks: defaultNeg,
    explanation: "",
    image_path: null,
    image_metadata: null,
  };
}

export function TestWizard({
  classes,
  batches,
  existingTest,
  initialQuestions = [],
  hasAttempts = false,
  basePath,
}: TestWizardProps) {
  const router = useRouter();
  const [step, setStep] = React.useState<1 | 2 | 3 | 4 | 5>(1);
  const [testId, setTestId] = React.useState<string | null>(existingTest?.id ?? null);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [success, setSuccess] = React.useState<string | null>(null);

  // Step 1: Basic Details
  const [title, setTitle] = React.useState(existingTest?.title ?? "");
  const [classId, setClassId] = React.useState(existingTest?.class_id ?? "");
  const [batchId, setBatchId] = React.useState(existingTest?.batch_id ?? "");
  const [subject, setSubject] = React.useState(existingTest?.subject ?? "");
  const [chapter, setChapter] = React.useState(existingTest?.chapter ?? "");
  const [description, setDescription] = React.useState(existingTest?.description ?? "");
  const [instructions, setInstructions] = React.useState(
    existingTest?.instructions ??
      "Read each question carefully. Select the best option. Auto-submission occurs when the timer expires."
  );
  const [testType, setTestType] = React.useState<TestType>(
    existingTest?.test_type ?? "online_mcq"
  );

  // Step 2: Settings
  const [durationMinutes, setDurationMinutes] = React.useState(
    existingTest?.duration_minutes ?? 30
  );
  const [offlineTotalMarks, setOfflineTotalMarks] = React.useState(
    existingTest?.total_marks ?? 100
  );
  const [passingMarks, setPassingMarks] = React.useState(
    existingTest?.passing_marks ?? 10
  );
  const [negativeMarkingEnabled, setNegativeMarkingEnabled] = React.useState(
    existingTest?.negative_marking_enabled ?? false
  );
  const [negativeMarks, setNegativeMarks] = React.useState(
    existingTest?.negative_marks ?? 1
  );
  const [maxAttempts, setMaxAttempts] = React.useState(
    existingTest?.max_attempts ?? 1
  );
  const [examDate, setExamDate] = React.useState(existingTest?.exam_date ?? "");
  const [resultPublishMode, setResultPublishMode] =
    React.useState<ResultPublishMode>(
      existingTest?.result_publish_mode ?? "manual"
    );

  // Step 3: Questions (Mode A Manual + Mode B Excel/ZIP/Images)
  const [questions, setQuestions] = React.useState<TestQuestionInput[]>(
    initialQuestions.length > 0 ? initialQuestions : []
  );
  const [questionMode, setQuestionMode] = React.useState<"manual" | "excel">("manual");
  const [editingIndex, setEditingIndex] = React.useState<number>(0);
  const [previewOpen, setPreviewOpen] = React.useState(false);

  // Excel & Image Import State
  const [excelParse, setExcelParse] = React.useState<ExcelParseResult | null>(null);
  const [imageImportMode, setImageImportMode] = React.useState<"zip" | "separate">("zip");
  const [zipImages, setZipImages] = React.useState<Map<string, ExtractedZipImage>>(
    new Map()
  );
  const [zipErrors, setZipErrors] = React.useState<string[]>([]);
  const [separateImages, setSeparateImages] = React.useState<
    { key: string; file: File; previewUrl: string }[]
  >([]);
  const [separateAssignments, setSeparateAssignments] = React.useState<
    Record<number, string>
  >({});

  // Step 4: Schedule
  const [publishTiming, setPublishTiming] = React.useState<"immediate" | "scheduled">(
    existingTest?.status === "scheduled" ? "scheduled" : "immediate"
  );
  const [startsAt, setStartsAt] = React.useState(
    toLocalDateTimeInput(existingTest?.starts_at)
  );
  const [endsAt, setEndsAt] = React.useState(
    toLocalDateTimeInput(existingTest?.ends_at)
  );

  const filteredBatches = React.useMemo(
    () => (classId ? batches.filter((b) => b.class_id === classId) : []),
    [batches, classId]
  );

  const selectedClassObj = classes.find((c) => c.id === classId);
  const selectedBatchObj = batches.find((b) => b.id === batchId);

  const computedTotalMarks =
    testType === "offline_exam"
      ? offlineTotalMarks
      : questions.reduce((sum, q) => sum + Number(q.marks || 0), 0);

  // LocalStorage autosave for draft questions
  React.useEffect(() => {
    if (!testId || questions.length === 0) return;
    try {
      localStorage.setItem(
        `ss_test_draft_${testId}`,
        JSON.stringify(questions)
      );
    } catch {
      // ignore storage quota errors
    }
  }, [testId, questions]);

  function handleClassChange(nextClassId: string) {
    setClassId(nextClassId);
    setBatchId("");
  }

  function handleBatchChange(nextBatchId: string) {
    setBatchId(nextBatchId);
    const b = batches.find((item) => item.id === nextBatchId);
    if (b?.subject_name && !subject.trim()) {
      setSubject(b.subject_name);
    }
  }

  async function persistTestDetails(): Promise<string | null> {
    setError(null);
    setSuccess(null);

    const payload = {
      title,
      classId,
      batchId,
      subject,
      chapter,
      description,
      instructions,
      testType,
      durationMinutes: Number(durationMinutes),
      passingMarks: Number(passingMarks),
      negativeMarkingEnabled,
      negativeMarks: negativeMarkingEnabled ? Number(negativeMarks) : 0,
      maxAttempts: Number(maxAttempts),
      startsAt,
      endsAt,
      examDate,
      totalMarks: Number(offlineTotalMarks),
      resultPublishMode,
    };

    if (!testId) {
      const res = await createTestAction(payload);
      if (!res.success || !res.data) {
        setError(res.error ?? "Failed to create draft test.");
        return null;
      }
      setTestId(res.data.testId);
      return res.data.testId;
    } else {
      const res = await updateTestDetailsAction(testId, payload);
      if (!res.success) {
        setError(res.error ?? "Failed to update test settings.");
        return null;
      }
      return testId;
    }
  }

  async function handleNextFromStep1() {
    if (!title.trim() || !classId || !batchId || !subject.trim()) {
      setError("Please fill in Test Title, Academic Class, Batch, and Subject.");
      return;
    }
    setError(null);
    setStep(2);
  }

  async function handleNextFromStep2() {
    if (durationMinutes < 1) {
      setError("Duration must be at least 1 minute.");
      return;
    }
    if (passingMarks < 0) {
      setError("Passing marks cannot be negative.");
      return;
    }
    setBusy(true);
    const id = await persistTestDetails();
    setBusy(false);
    if (!id) return;

    if (testType === "offline_exam") {
      setStep(4);
    } else {
      if (questions.length === 0) {
        setQuestions([
          createEmptyQuestion(negativeMarkingEnabled ? negativeMarks : 0),
        ]);
        setEditingIndex(0);
      }
      setStep(3);
    }
  }

  async function uploadSingleFileToStorage(
    activeTestId: string,
    file: File
  ): Promise<{ path: string; metadata: { originalName: string; mimeType: string; sizeBytes: number } } | null> {
    const fd = new FormData();
    fd.append("file", file);
    const res = await fetch(`/api/tests/${activeTestId}/images/upload`, {
      method: "POST",
      body: fd,
    });
    const json = (await res.json().catch(() => ({}))) as {
      path?: string;
      metadata?: { originalName: string; mimeType: string; sizeBytes: number };
      error?: string;
    };
    if (!res.ok || !json.path) {
      setError(json.error ?? "Image upload failed.");
      return null;
    }
    return {
      path: json.path,
      metadata: json.metadata ?? {
        originalName: file.name,
        mimeType: file.type || "image/png",
        sizeBytes: file.size,
      },
    };
  }

  async function handleQuestionImageUpload(idx: number, file: File) {
    if (!testId) return;
    setBusy(true);
    setError(null);
    const uploaded = await uploadSingleFileToStorage(testId, file);
    setBusy(false);
    if (!uploaded) return;

    setQuestions((prev) =>
      prev.map((q, i) =>
        i === idx
          ? { ...q, image_path: uploaded.path, image_metadata: uploaded.metadata }
          : q
      )
    );
  }

  function handleRemoveQuestionImage(idx: number) {
    setQuestions((prev) =>
      prev.map((q, i) =>
        i === idx ? { ...q, image_path: null, image_metadata: null } : q
      )
    );
  }

  function updateCurrentQuestion(patch: Partial<TestQuestionInput>) {
    setQuestions((prev) =>
      prev.map((q, i) => (i === editingIndex ? { ...q, ...patch } : q))
    );
  }

  function updateOptionText(optIdx: number, text: string) {
    setQuestions((prev) =>
      prev.map((q, i) => {
        if (i !== editingIndex) return q;
        const nextOpts = q.options.map((o, oi) =>
          oi === optIdx ? { ...o, text } : o
        );
        return { ...q, options: nextOpts };
      })
    );
  }

  function handleAddQuestion() {
    const next = createEmptyQuestion(negativeMarkingEnabled ? negativeMarks : 0);
    setQuestions((prev) => {
      const updated = [...prev, next];
      setEditingIndex(updated.length - 1);
      return updated;
    });
  }

  function handleDuplicateQuestion(idx: number) {
    const target = questions[idx];
    if (!target) return;
    const copy: TestQuestionInput = {
      ...target,
      external_question_id: "",
      options: target.options.map((o) => ({ ...o })),
    };
    setQuestions((prev) => {
      const next = [...prev];
      next.splice(idx + 1, 0, copy);
      setEditingIndex(idx + 1);
      return next;
    });
  }

  function handleDeleteQuestion(idx: number) {
    if (questions.length <= 1) {
      setError("At least one question is required.");
      return;
    }
    setQuestions((prev) => {
      const next = prev.filter((_, i) => i !== idx);
      setEditingIndex((cur) => Math.max(0, Math.min(cur, next.length - 1)));
      return next;
    });
  }

  function handleMoveQuestion(idx: number, dir: -1 | 1) {
    const targetIdx = idx + dir;
    if (targetIdx < 0 || targetIdx >= questions.length) return;
    setQuestions((prev) => {
      const next = [...prev];
      const [item] = next.splice(idx, 1);
      next.splice(targetIdx, 0, item);
      setEditingIndex(targetIdx);
      return next;
    });
  }

  async function handleSaveManualQuestions(advanceToStep4: boolean) {
    if (!testId) return;
    if (questions.length === 0) {
      setError("Add at least one question before continuing.");
      return;
    }
    for (let i = 0; i < questions.length; i++) {
      const q = questions[i];
      if (!q.question_text.trim()) {
        setError(`Question ${i + 1}: Question text is empty.`);
        setEditingIndex(i);
        return;
      }
      for (const opt of q.options) {
        if (!opt.text.trim()) {
          setError(`Question ${i + 1}: Option ${opt.key} is empty.`);
          setEditingIndex(i);
          return;
        }
      }
    }

    setBusy(true);
    setError(null);
    const res = await saveTestQuestionsAction(testId, questions);
    setBusy(false);

    if (!res.success) {
      setError(res.error ?? "Failed to save questions.");
      return;
    }
    setSuccess("Questions saved to draft.");
    try {
      localStorage.removeItem(`ss_test_draft_${testId}`);
    } catch {
      // ignore storage errors
    }
    if (advanceToStep4) setStep(4);
  }

  // Mode B: Excel File Handler
  async function handleExcelFileSelect(file: File) {
    setError(null);
    setSuccess(null);
    if (!file.name.toLowerCase().endsWith(".xlsx")) {
      setError("Unsupported file format. Please upload an .xlsx Excel file.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError("Excel file exceeds maximum size of 5 MB.");
      return;
    }
    const buf = await file.arrayBuffer();
    const parsed = await parseQuestionExcelBuffer(buf, {
      negativeMarkingEnabled,
      defaultNegativeMarks: negativeMarks,
    });
    setExcelParse(parsed);

    // Pre-populate separate image assignments if Excel has Image Filename
    const initialMap: Record<number, string> = {};
    for (const q of parsed.validQuestions) {
      if (q.imageFilename) {
        initialMap[q.rowNumber] = q.imageFilename.trim().toLowerCase();
      }
    }
    setSeparateAssignments(initialMap);
  }

  async function handleZipFileSelect(file: File) {
    setError(null);
    if (!file.name.toLowerCase().endsWith(".zip")) {
      setError("Please upload a valid .zip archive.");
      return;
    }
    const buf = await file.arrayBuffer();
    const extracted = await extractValidatedImagesFromZip(buf);
    setZipImages(extracted.imagesByName);
    setZipErrors(extracted.errors);
  }

  async function handleSeparateImagesSelect(files: FileList) {
    setError(null);
    const errs: string[] = [];
    const accepted: { key: string; file: File; previewUrl: string }[] = [];

    for (const file of Array.from(files)) {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const val = validateQuestionImageBytes({
        filename: file.name,
        declaredMime: file.type || undefined,
        bytes,
      });
      if (!val.valid) {
        errs.push(val.error ?? `${file.name}: Invalid image`);
        continue;
      }
      accepted.push({
        key: file.name.toLowerCase(),
        file,
        previewUrl: URL.createObjectURL(file),
      });
    }
    if (errs.length > 0) setError(errs.join(" "));
    setSeparateImages((prev) => [...prev, ...accepted]);
  }

  const zipReconciliation = React.useMemo(() => {
    if (!excelParse || imageImportMode !== "zip") return null;
    return reconcileExcelAndZipImages(
      excelParse.validQuestions.map((q) => ({
        rowNumber: q.rowNumber,
        filename: q.imageFilename,
      })),
      zipImages
    );
  }, [excelParse, zipImages, imageImportMode]);

  async function handleConfirmExcelImport() {
    if (!testId || !excelParse) return;
    if (excelParse.invalidCount > 0 || excelParse.validCount === 0) {
      setError("Resolve all Excel validation errors before importing.");
      return;
    }

    if (imageImportMode === "zip") {
      if (zipErrors.length > 0) {
        setError("Resolve ZIP archive errors before importing.");
        return;
      }
      if (zipReconciliation && zipReconciliation.missingReferences.length > 0) {
        setError("Some Excel image references are missing in the ZIP archive.");
        return;
      }
    }

    setBusy(true);
    setError(null);
    setSuccess(null);

    const uploadedPathByKey = new Map<
      string,
      { path: string; metadata: { originalName: string; mimeType: string; sizeBytes: number } }
    >();

    // Upload only validated & matched images to private Supabase Storage
    if (imageImportMode === "zip") {
      for (const q of excelParse.validQuestions) {
        if (!q.imageFilename) continue;
        const key = q.imageFilename.trim().toLowerCase();
        if (uploadedPathByKey.has(key)) continue;
        const img = zipImages.get(key);
        if (!img) continue;
        const blob = new Blob([new Uint8Array(img.bytes)], { type: img.mimeType });
        const fileObj = new File([blob], img.filename, { type: img.mimeType });
        const uploaded = await uploadSingleFileToStorage(testId, fileObj);
        if (!uploaded) {
          setBusy(false);
          return;
        }
        uploadedPathByKey.set(key, uploaded);
      }
    } else {
      for (const q of excelParse.validQuestions) {
        const assignedKey = separateAssignments[q.rowNumber];
        if (!assignedKey || uploadedPathByKey.has(assignedKey)) continue;
        const img = separateImages.find((s) => s.key === assignedKey);
        if (!img) continue;
        const uploaded = await uploadSingleFileToStorage(testId, img.file);
        if (!uploaded) {
          setBusy(false);
          return;
        }
        uploadedPathByKey.set(assignedKey, uploaded);
      }
    }

    const finalQuestions: TestQuestionInput[] = excelParse.validQuestions.map((q) => {
      const key =
        imageImportMode === "zip"
          ? q.imageFilename?.trim().toLowerCase() ?? ""
          : separateAssignments[q.rowNumber] ?? "";
      const uploaded = key ? uploadedPathByKey.get(key) : undefined;
      return {
        external_question_id: q.external_question_id ?? null,
        question_text: q.question_text,
        options: q.options,
        correct_answer: q.correct_answer,
        marks: q.marks,
        negative_marks: q.negative_marks,
        explanation: q.explanation ?? null,
        image_path: uploaded?.path ?? null,
        image_metadata: uploaded?.metadata ?? null,
      };
    });

    const saveRes = await saveTestQuestionsAction(testId, finalQuestions);
    setBusy(false);

    if (!saveRes.success) {
      setError(saveRes.error ?? "Failed to import questions.");
      return;
    }

    setQuestions(finalQuestions);
    try {
      localStorage.removeItem(`ss_test_draft_${testId}`);
    } catch {
      // ignore storage errors
    }
    setEditingIndex(0);
    setQuestionMode("manual");
    setSuccess(
      `Imported ${finalQuestions.length} question(s) successfully! You can review them or proceed to Schedule.`
    );
  }

  async function handleStep4Continue() {
    if (startsAt && endsAt && new Date(endsAt) <= new Date(startsAt)) {
      setError("End date & time must be after start date & time.");
      return;
    }
    if (publishTiming === "scheduled" && !startsAt) {
      setError("Select a start date & time for scheduled publishing.");
      return;
    }
    setError(null);
    setStep(5);
  }

  async function handleFinalAction(
    action: "draft" | "schedule" | "publish"
  ) {
    if (!testId) return;
    setBusy(true);
    setError(null);

    const res = await scheduleOrPublishTestAction({
      testId,
      action,
      startsAt,
      endsAt,
      resultPublishMode,
    });

    setBusy(false);
    if (!res.success) {
      setError(res.error ?? "Failed to update test status.");
      return;
    }

    router.push(`${basePath}/${testId}`);
    router.refresh();
  }

  const currentQuestion = questions[editingIndex];

  return (
    <div className="space-y-6">
      {/* Stepper */}
      <div className="flex flex-nowrap overflow-x-auto gap-2 pb-1 -mx-4 px-4 sm:mx-0 sm:px-0 sm:grid sm:grid-cols-5">
        {[
          { num: 1, label: "1. Details" },
          { num: 2, label: "2. Settings" },
          { num: 3, label: "3. Questions" },
          { num: 4, label: "4. Schedule" },
          { num: 5, label: "5. Review" },
        ].map((s) => {
          const active = step === s.num;
          const completed = step > s.num;
          return (
            <button
              key={s.num}
              type="button"
              disabled={!testId && s.num > 1}
              onClick={() => {
                if (s.num === 3 && testType === "offline_exam") return;
                setStep(s.num as 1 | 2 | 3 | 4 | 5);
              }}
              className={`shrink-0 whitespace-nowrap py-2.5 px-3 sm:px-2 rounded-lg text-xs font-semibold border transition-colors text-center cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                active
                  ? "bg-forest text-white border-forest"
                  : completed
                  ? "bg-sage-soft text-forest border-sage-border"
                  : "bg-surface text-foreground-muted border-border"
              }`}
            >
              {s.label}
            </button>
          );
        })}
      </div>

      {hasAttempts && (
        <Alert variant="warning" title="Attempts Already Recorded">
          Students have already attempted this test. Structural editing and bulk question replacement are locked; use the Answer-Key Review panel on the test detail page for controlled corrections.
        </Alert>
      )}

      {error && <Alert variant="error">{error}</Alert>}
      {success && <Alert variant="success">{success}</Alert>}

      {/* STEP 1: BASIC DETAILS */}
      {step === 1 && (
        <Card>
          <CardHeader>
            <CardTitle>Step 1 — Basic Details</CardTitle>
            <CardDescription>
              Link the test to an existing Academic Class and Batch
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="md:col-span-2 space-y-1.5">
                <label className="text-xs font-semibold text-foreground">
                  Test Title *
                </label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g., Science Chapter 3 — Metals & Non-Metals Unit Test"
                  className="w-full h-10 px-3 rounded-lg bg-surface text-sm border border-border-strong focus:outline-none focus:ring-2 focus:ring-forest/20 focus:border-forest"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-foreground">
                  Academic Class *
                </label>
                <select
                  value={classId}
                  onChange={(e) => handleClassChange(e.target.value)}
                  disabled={hasAttempts}
                  className="w-full h-10 px-3 rounded-lg bg-surface text-sm border border-border-strong focus:outline-none focus:ring-2 focus:ring-forest/20 focus:border-forest"
                >
                  <option value="">Select class...</option>
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {formatClassLabel(c)}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-foreground">
                  Assigned Batch *
                </label>
                <select
                  value={batchId}
                  disabled={!classId || hasAttempts}
                  onChange={(e) => handleBatchChange(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg bg-surface text-sm border border-border-strong focus:outline-none focus:ring-2 focus:ring-forest/20 focus:border-forest disabled:opacity-60"
                >
                  <option value="">
                    {classId ? "Select batch..." : "Select a class first..."}
                  </option>
                  {filteredBatches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                      {b.subject_name ? ` (${b.subject_name})` : ""}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-foreground">
                  Subject *
                </label>
                <input
                  type="text"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="e.g., Science, Mathematics"
                  className="w-full h-10 px-3 rounded-lg bg-surface text-sm border border-border-strong focus:outline-none focus:ring-2 focus:ring-forest/20 focus:border-forest"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-foreground">
                  Chapter / Topic
                </label>
                <input
                  type="text"
                  value={chapter}
                  onChange={(e) => setChapter(e.target.value)}
                  placeholder="e.g., Chemical Reactions & Equations"
                  className="w-full h-10 px-3 rounded-lg bg-surface text-sm border border-border-strong focus:outline-none focus:ring-2 focus:ring-forest/20 focus:border-forest"
                />
              </div>

              <div className="md:col-span-2 space-y-1.5">
                <label className="text-xs font-semibold text-foreground">
                  Test Type *
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    disabled={Boolean(testId)}
                    onClick={() => setTestType("online_mcq")}
                    className={`p-3.5 rounded-xl border text-left transition-colors cursor-pointer disabled:opacity-70 ${
                      testType === "online_mcq"
                        ? "border-forest bg-forest-soft"
                        : "border-border bg-surface"
                    }`}
                  >
                    <p className="text-sm font-semibold text-foreground">
                      Online MCQ Test
                    </p>
                    <p className="text-xs text-foreground-muted mt-0.5">
                      Strict timer, auto-grading, Excel/ZIP import &amp; diagrams
                    </p>
                  </button>
                  <button
                    type="button"
                    disabled={Boolean(testId)}
                    onClick={() => setTestType("offline_exam")}
                    className={`p-3.5 rounded-xl border text-left transition-colors cursor-pointer disabled:opacity-70 ${
                      testType === "offline_exam"
                        ? "border-forest bg-forest-soft"
                        : "border-border bg-surface"
                    }`}
                  >
                    <p className="text-sm font-semibold text-foreground">
                      Offline Examination
                    </p>
                    <p className="text-xs text-foreground-muted mt-0.5">
                      Classroom paper test with manual or Excel marks entry
                    </p>
                  </button>
                </div>
              </div>

              <div className="md:col-span-2 space-y-1.5">
                <label className="text-xs font-semibold text-foreground">
                  Description
                </label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Optional syllabus notes or test overview..."
                  className="w-full p-3 rounded-lg bg-surface text-sm border border-border-strong focus:outline-none focus:ring-2 focus:ring-forest/20 focus:border-forest"
                />
              </div>

              <div className="md:col-span-2 space-y-1.5">
                <label className="text-xs font-semibold text-foreground">
                  Student Instructions
                </label>
                <textarea
                  rows={3}
                  value={instructions}
                  onChange={(e) => setInstructions(e.target.value)}
                  className="w-full p-3 rounded-lg bg-surface text-sm border border-border-strong focus:outline-none focus:ring-2 focus:ring-forest/20 focus:border-forest"
                />
              </div>
            </div>

            <div className="flex justify-end pt-2">
              <Button type="button" onClick={handleNextFromStep1}>
                <span>Next: Settings</span>
                <ArrowRight className="h-4 w-4" />
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* STEP 2: SETTINGS */}
      {step === 2 && (
        <Card>
          <CardHeader>
            <CardTitle>Step 2 — Test Settings</CardTitle>
            <CardDescription>
              Configure duration, passing criteria, negative marking, and result release mode
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {testType === "online_mcq" ? (
                <>
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-foreground">
                      Duration (minutes) *
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={600}
                      value={durationMinutes}
                      onChange={(e) => setDurationMinutes(Number(e.target.value))}
                      className="w-full h-10 px-3 rounded-lg bg-surface text-sm border border-border-strong"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-foreground">
                      Maximum Attempts
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={10}
                      value={maxAttempts}
                      onChange={(e) => setMaxAttempts(Number(e.target.value))}
                      className="w-full h-10 px-3 rounded-lg bg-surface text-sm border border-border-strong"
                    />
                  </div>
                </>
              ) : (
                <>
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-foreground">
                      Total Maximum Marks *
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={10000}
                      value={offlineTotalMarks}
                      onChange={(e) => setOfflineTotalMarks(Number(e.target.value))}
                      className="w-full h-10 px-3 rounded-lg bg-surface text-sm border border-border-strong"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-foreground">
                      Examination Date
                    </label>
                    <input
                      type="date"
                      value={examDate}
                      onChange={(e) => setExamDate(e.target.value)}
                      className="w-full h-10 px-3 rounded-lg bg-surface text-sm border border-border-strong"
                    />
                  </div>
                </>
              )}

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-foreground">
                  Passing Marks
                </label>
                <input
                  type="number"
                  min={0}
                  step="0.5"
                  value={passingMarks}
                  onChange={(e) => setPassingMarks(Number(e.target.value))}
                  className="w-full h-10 px-3 rounded-lg bg-surface text-sm border border-border-strong"
                />
              </div>

              {testType === "online_mcq" && (
                <>
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-foreground flex items-center gap-2 pt-1">
                      <input
                        type="checkbox"
                        checked={negativeMarkingEnabled}
                        onChange={(e) =>
                          setNegativeMarkingEnabled(e.target.checked)
                        }
                        className="h-4 w-4 accent-forest"
                      />
                      <span>Enable Negative Marking</span>
                    </label>
                    <p className="text-xs text-foreground-muted">
                      Deduct marks for incorrect MCQ answers
                    </p>
                  </div>

                  {negativeMarkingEnabled && (
                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-foreground">
                        Default Negative Marks per Wrong Answer
                      </label>
                      <input
                        type="number"
                        min={0}
                        step="0.25"
                        value={negativeMarks}
                        onChange={(e) => setNegativeMarks(Number(e.target.value))}
                        className="w-full h-10 px-3 rounded-lg bg-surface text-sm border border-border-strong"
                      />
                    </div>
                  )}
                </>
              )}

              <div className="space-y-1.5 sm:col-span-2 lg:col-span-3">
                <label className="text-xs font-semibold text-foreground">
                  Result Publication Mode
                </label>
                <select
                  value={resultPublishMode}
                  onChange={(e) =>
                    setResultPublishMode(e.target.value as ResultPublishMode)
                  }
                  className="w-full h-10 px-3 rounded-lg bg-surface text-sm border border-border-strong"
                >
                  <option value="manual">
                    Teacher Review Before Publication (Recommended)
                  </option>
                  <option value="immediate_after_submit">
                    Publish Immediately After Student Submission
                  </option>
                </select>
              </div>
            </div>

            <div className="flex justify-between pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setStep(1)}
              >
                <ArrowLeft className="h-4 w-4" />
                <span>Back</span>
              </Button>
              <Button
                type="button"
                isLoading={busy}
                onClick={handleNextFromStep2}
              >
                <span>
                  {testType === "offline_exam"
                    ? "Save & Continue to Schedule"
                    : "Save & Add Questions"}
                </span>
                <ArrowRight className="h-4 w-4" />
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* STEP 3: QUESTION CREATION (ONLINE MCQ) */}
      {step === 3 && testType === "online_mcq" && (
        <div className="space-y-5">
          {/* Mode Switcher */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex rounded-lg border border-border bg-surface p-1">
              <button
                type="button"
                onClick={() => setQuestionMode("manual")}
                className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                  questionMode === "manual"
                    ? "bg-forest text-white"
                    : "text-foreground-secondary hover:text-foreground"
                }`}
              >
                Mode A: Manual Editor ({questions.length})
              </button>
              <button
                type="button"
                onClick={() => setQuestionMode("excel")}
                className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                  questionMode === "excel"
                    ? "bg-forest text-white"
                    : "text-foreground-secondary hover:text-foreground"
                }`}
              >
                Mode B: Excel Bulk Import
              </button>
            </div>

            <div className="flex items-center gap-2">
              <Badge variant="sage">
                {questions.length} Qs • {computedTotalMarks} Marks
              </Badge>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setPreviewOpen((v) => !v)}
              >
                <Eye className="h-3.5 w-3.5" />
                <span>{previewOpen ? "Hide Preview" : "Preview"}</span>
              </Button>
            </div>
          </div>

          {previewOpen && currentQuestion && (
            <Card className="border-gold-border bg-gold-soft/40">
              <CardHeader>
                <CardTitle className="text-sm">
                  Student Preview — Question {editingIndex + 1} ({currentQuestion.marks} marks)
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <p className="text-sm font-medium text-foreground whitespace-pre-wrap">
                  {currentQuestion.question_text || "(Empty question)"}
                </p>
                {currentQuestion.image_path && testId && (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={`/api/tests/${testId}/images/signed-url?path=${encodeURIComponent(
                      currentQuestion.image_path
                    )}`}
                    alt={`Question ${editingIndex + 1} diagram`}
                    className="max-h-60 rounded-lg border border-border object-contain bg-white p-2"
                  />
                )}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {currentQuestion.options.map((opt) => (
                    <div
                      key={opt.key}
                      className={`p-2.5 rounded-lg border text-xs ${
                        opt.key === currentQuestion.correct_answer
                          ? "border-success bg-success-soft font-semibold"
                          : "border-border bg-surface"
                      }`}
                    >
                      <span className="font-bold mr-1.5">{opt.key}.</span>
                      {opt.text || "—"}
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}

          {/* MODE A: MANUAL QUESTION EDITOR */}
          {questionMode === "manual" && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* Question List Sidebar */}
              <Card className="lg:col-span-4">
                <CardHeader className="flex flex-row items-center justify-between pb-3">
                  <CardTitle className="text-sm">Questions</CardTitle>
                  <Button
                    type="button"
                    size="sm"
                    disabled={hasAttempts}
                    onClick={handleAddQuestion}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Add</span>
                  </Button>
                </CardHeader>
                <CardContent className="p-2 space-y-1.5 max-h-[480px] overflow-y-auto">
                  {questions.map((q, idx) => (
                    <div
                      key={idx}
                      onClick={() => setEditingIndex(idx)}
                      className={`p-2.5 rounded-lg border text-left cursor-pointer transition-colors ${
                        idx === editingIndex
                          ? "border-forest bg-forest-soft"
                          : "border-border hover:bg-surface-muted"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-foreground">
                          Q{idx + 1} • {q.marks}m
                        </span>
                        <div className="flex items-center gap-1">
                          {q.image_path && (
                            <Badge variant="sage" className="text-[10px] px-1.5 py-0">
                              Img
                            </Badge>
                          )}
                          <Badge variant="default" className="text-[10px] px-1.5 py-0">
                            {q.correct_answer}
                          </Badge>
                        </div>
                      </div>
                      <p className="text-xs text-foreground-muted truncate mt-1">
                        {q.question_text || "Untitled question"}
                      </p>
                    </div>
                  ))}
                </CardContent>
              </Card>

              {/* Active Question Form */}
              {currentQuestion && (
                <Card className="lg:col-span-8">
                  <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-3">
                    <CardTitle className="text-sm">
                      Edit Question {editingIndex + 1}
                    </CardTitle>
                    <div className="flex items-center gap-1.5">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={editingIndex === 0 || hasAttempts}
                        onClick={() => handleMoveQuestion(editingIndex, -1)}
                        title="Move Up"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={editingIndex === questions.length - 1 || hasAttempts}
                        onClick={() => handleMoveQuestion(editingIndex, 1)}
                        title="Move Down"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={hasAttempts}
                        onClick={() => handleDuplicateQuestion(editingIndex)}
                        title="Duplicate Question"
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={questions.length <= 1 || hasAttempts}
                        onClick={() => handleDeleteQuestion(editingIndex)}
                        title="Delete Question"
                      >
                        <Trash2 className="h-3.5 w-3.5 text-danger" />
                      </Button>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    {/* Science & Math Symbol Helper */}
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label className="text-xs font-semibold text-foreground">
                          Question Text *
                        </label>
                        <div className="flex flex-wrap items-center gap-1">
                          {SCIENCE_SYMBOLS.map((sym) => (
                            <button
                              key={sym}
                              type="button"
                              disabled={hasAttempts}
                              onClick={() =>
                                updateCurrentQuestion({
                                  question_text: `${currentQuestion.question_text}${sym}`,
                                })
                              }
                              className="px-1.5 py-0.5 text-xs rounded border border-border bg-surface-muted hover:bg-sage-soft cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                            >
                              {sym}
                            </button>
                          ))}
                        </div>
                      </div>
                      <textarea
                        rows={3}
                        disabled={hasAttempts}
                        value={currentQuestion.question_text}
                        onChange={(e) =>
                          updateCurrentQuestion({ question_text: e.target.value })
                        }
                        placeholder="Enter question text (supports Unicode, formulas, superscripts/subscripts)..."
                        className="w-full p-3 rounded-lg bg-surface text-sm border border-border-strong focus:outline-none focus:ring-2 focus:ring-forest/20 focus:border-forest"
                      />
                    </div>

                    {/* Question Image Upload */}
                    <div className="p-3 rounded-lg border border-border bg-surface-muted/40 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                          <ImagePlus className="h-3.5 w-3.5 text-forest" />
                          <span>Question Diagram / Image (JPG, PNG, WebP, max 5 MB)</span>
                        </span>
                        {currentQuestion.image_path && !hasAttempts && (
                          <button
                            type="button"
                            onClick={() => handleRemoveQuestionImage(editingIndex)}
                            className="text-xs text-danger hover:underline cursor-pointer"
                          >
                            Remove Image
                          </button>
                        )}
                      </div>

                      {currentQuestion.image_path && testId && (
                        /* eslint-disable-next-line @next/next/no-img-element */
                        <img
                          src={`/api/tests/${testId}/images/signed-url?path=${encodeURIComponent(
                            currentQuestion.image_path
                          )}`}
                          alt="Question diagram"
                          className="max-h-44 rounded-lg border border-border bg-white p-1.5 object-contain"
                        />
                      )}

                      {!hasAttempts && (
                        <input
                          type="file"
                          accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) handleQuestionImageUpload(editingIndex, f);
                          }}
                          className="text-xs text-foreground-muted file:mr-3 file:py-1.5 file:px-3 file:rounded-md file:border file:border-border-strong file:bg-surface file:text-xs file:font-medium file:cursor-pointer"
                        />
                      )}
                    </div>

                    {/* Options A-D */}
                    <div className="space-y-2.5">
                      <label className="text-xs font-semibold text-foreground">
                        Options &amp; Correct Answer *
                      </label>
                      {currentQuestion.options.map((opt, oi) => (
                        <div key={opt.key} className="flex items-center gap-2.5">
                          <input
                            type="radio"
                            name={`correct-${editingIndex}`}
                            checked={currentQuestion.correct_answer === opt.key}
                            disabled={hasAttempts}
                            onChange={() =>
                              updateCurrentQuestion({
                                correct_answer: opt.key as OptionKey,
                              })
                            }
                            aria-label={`Mark Option ${opt.key} as correct`}
                            className="h-4 w-4 accent-forest shrink-0"
                          />
                          <span className="text-xs font-bold w-5 shrink-0">
                            {opt.key}.
                          </span>
                          <input
                            type="text"
                            disabled={hasAttempts}
                            value={opt.text}
                            onChange={(e) => updateOptionText(oi, e.target.value)}
                            placeholder={`Option ${opt.key}`}
                            className="flex-1 h-9 px-3 rounded-lg bg-surface text-sm border border-border-strong"
                          />
                        </div>
                      ))}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <label className="text-xs font-semibold text-foreground">
                          Marks *
                        </label>
                        <input
                          type="number"
                          min={0.5}
                          step="0.5"
                          disabled={hasAttempts}
                          value={currentQuestion.marks}
                          onChange={(e) =>
                            updateCurrentQuestion({ marks: Number(e.target.value) })
                          }
                          className="w-full h-9 px-3 rounded-lg bg-surface text-sm border border-border-strong"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-xs font-semibold text-foreground">
                          Negative Marks
                        </label>
                        <input
                          type="number"
                          min={0}
                          step="0.25"
                          disabled={hasAttempts || !negativeMarkingEnabled}
                          value={
                            negativeMarkingEnabled
                              ? currentQuestion.negative_marks
                              : 0
                          }
                          onChange={(e) =>
                            updateCurrentQuestion({
                              negative_marks: Number(e.target.value),
                            })
                          }
                          className="w-full h-9 px-3 rounded-lg bg-surface text-sm border border-border-strong disabled:opacity-60"
                        />
                      </div>
                    </div>

                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-foreground">
                        Explanation (Optional, shown in teacher review)
                      </label>
                      <textarea
                        rows={2}
                        value={currentQuestion.explanation ?? ""}
                        onChange={(e) =>
                          updateCurrentQuestion({ explanation: e.target.value })
                        }
                        className="w-full p-2.5 rounded-lg bg-surface text-sm border border-border-strong"
                      />
                    </div>
                  </CardContent>
                </Card>
              )}
            </div>
          )}

          {/* MODE B: EXCEL BULK IMPORT + ZIP / SEPARATE IMAGE UPLOAD */}
          {questionMode === "excel" && (
            <Card>
              <CardHeader className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div>
                  <CardTitle className="text-base">
                    Excel Bulk Question Import (.xlsx)
                  </CardTitle>
                  <CardDescription>
                    Download the official template, upload your Excel file, and attach question images via ZIP or separate upload.
                  </CardDescription>
                </div>
                <a
                  href="/api/tests/template"
                  download
                  className="inline-flex items-center gap-2 h-9 px-3.5 rounded-lg bg-sage-soft text-forest border border-sage-border text-xs font-semibold hover:bg-sage-border/50 transition-colors shrink-0"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Download Excel Template</span>
                </a>
              </CardHeader>
              <CardContent className="space-y-5">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="p-4 rounded-xl border border-border bg-surface-muted/30 space-y-2">
                    <p className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                      <FileSpreadsheet className="h-4 w-4 text-forest" />
                      <span>1. Upload Excel Questions (.xlsx)</span>
                    </p>
                    <input
                      type="file"
                      accept=".xlsx"
                      disabled={hasAttempts}
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) handleExcelFileSelect(f);
                      }}
                      className="text-xs text-foreground-muted file:mr-3 file:py-1.5 file:px-3 file:rounded-md file:border file:border-border-strong file:bg-surface file:text-xs file:font-medium"
                    />
                  </div>

                  <div className="p-4 rounded-xl border border-border bg-surface-muted/30 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                        <FolderArchive className="h-4 w-4 text-forest" />
                        <span>2. Question Images Method</span>
                      </p>
                      <div className="inline-flex rounded border border-border bg-surface p-0.5">
                        <button
                          type="button"
                          onClick={() => setImageImportMode("zip")}
                          className={`px-2 py-0.5 text-[11px] font-semibold rounded cursor-pointer ${
                            imageImportMode === "zip"
                              ? "bg-forest text-white"
                              : "text-foreground-muted"
                          }`}
                        >
                          ZIP Archive
                        </button>
                        <button
                          type="button"
                          onClick={() => setImageImportMode("separate")}
                          className={`px-2 py-0.5 text-[11px] font-semibold rounded cursor-pointer ${
                            imageImportMode === "separate"
                              ? "bg-forest text-white"
                              : "text-foreground-muted"
                          }`}
                        >
                          Separate Files
                        </button>
                      </div>
                    </div>

                    {imageImportMode === "zip" ? (
                      <input
                        type="file"
                        accept=".zip"
                        disabled={hasAttempts}
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) handleZipFileSelect(f);
                        }}
                        className="text-xs text-foreground-muted file:mr-3 file:py-1.5 file:px-3 file:rounded-md file:border file:border-border-strong file:bg-surface file:text-xs file:font-medium"
                      />
                    ) : (
                      <input
                        type="file"
                        multiple
                        accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                        disabled={hasAttempts}
                        onChange={(e) => {
                          if (e.target.files?.length) {
                            handleSeparateImagesSelect(e.target.files);
                          }
                        }}
                        className="text-xs text-foreground-muted file:mr-3 file:py-1.5 file:px-3 file:rounded-md file:border file:border-border-strong file:bg-surface file:text-xs file:font-medium"
                      />
                    )}
                  </div>
                </div>

                {/* Excel Parse Summary & Validation Preview */}
                {excelParse && (
                  <div className="space-y-4">
                    <div className="grid grid-cols-3 gap-3">
                      <div className="p-3 rounded-lg border border-border bg-surface text-center">
                        <p className="text-xs text-foreground-muted">Total Found</p>
                        <p className="text-xl font-bold tabular-nums">
                          {excelParse.totalFound}
                        </p>
                      </div>
                      <div className="p-3 rounded-lg border border-sage-border bg-success-soft text-center">
                        <p className="text-xs text-success font-medium">Valid</p>
                        <p className="text-xl font-bold text-success tabular-nums">
                          {excelParse.validCount}
                        </p>
                      </div>
                      <div className="p-3 rounded-lg border border-danger/20 bg-danger-soft text-center">
                        <p className="text-xs text-danger font-medium">Invalid</p>
                        <p className="text-xl font-bold text-danger tabular-nums">
                          {excelParse.invalidCount}
                        </p>
                      </div>
                    </div>

                    {(excelParse.errors.length > 0 || zipErrors.length > 0) && (
                      <Alert variant="error" title="Validation Errors">
                        <ul className="list-disc pl-4 space-y-1 text-xs max-h-40 overflow-y-auto">
                          {[...excelParse.errors, ...zipErrors].map((err, i) => (
                            <li key={i}>{err}</li>
                          ))}
                        </ul>
                      </Alert>
                    )}

                    {zipReconciliation && zipReconciliation.missingReferences.length > 0 && (
                      <Alert variant="error" title="Missing ZIP Images">
                        <ul className="list-disc pl-4 space-y-1 text-xs">
                          {zipReconciliation.missingReferences.map((m, i) => (
                            <li key={i}>{m}</li>
                          ))}
                        </ul>
                      </Alert>
                    )}

                    {zipReconciliation && zipReconciliation.unusedImages.length > 0 && (
                      <Alert variant="warning" title="Unused Images in ZIP">
                        Unused files: {zipReconciliation.unusedImages.join(", ")}
                      </Alert>
                    )}

                    {/* Separate Image Mapping Interface */}
                    {imageImportMode === "separate" &&
                      excelParse.validQuestions.length > 0 && (
                        <div className="border border-border rounded-xl overflow-hidden">
                          <div className="px-4 py-2.5 bg-surface-muted/60 border-b border-border flex items-center justify-between">
                            <span className="text-xs font-semibold text-foreground">
                              Question-to-Image Mapping ({separateImages.length} image(s) uploaded)
                            </span>
                          </div>
                          <div className="divide-y divide-border max-h-72 overflow-y-auto">
                            {excelParse.validQuestions.map((q) => {
                              const assignedKey = separateAssignments[q.rowNumber] ?? "";
                              const matched = separateImages.find(
                                (s) => s.key === assignedKey
                              );
                              return (
                                <div
                                  key={q.rowNumber}
                                  className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                                >
                                  <div className="min-w-0">
                                    <p className="text-xs font-semibold text-foreground truncate">
                                      Row {q.rowNumber}: {q.question_text}
                                    </p>
                                    {q.imageFilename && (
                                      <p className="text-[11px] text-foreground-muted">
                                        Excel Image Filename: {q.imageFilename}
                                      </p>
                                    )}
                                  </div>
                                  <div className="flex items-center gap-2 shrink-0">
                                    {matched && (
                                      /* eslint-disable-next-line @next/next/no-img-element */
                                      <img
                                        src={matched.previewUrl}
                                        alt={matched.file.name}
                                        className="h-9 w-9 rounded border border-border object-cover"
                                      />
                                    )}
                                    <select
                                      value={assignedKey}
                                      onChange={(e) =>
                                        setSeparateAssignments((prev) => ({
                                          ...prev,
                                          [q.rowNumber]: e.target.value,
                                        }))
                                      }
                                      className="h-8 px-2 rounded border border-border-strong bg-surface text-xs"
                                    >
                                      <option value="">No image</option>
                                      {separateImages.map((img) => (
                                        <option key={img.key} value={img.key}>
                                          {img.file.name}
                                        </option>
                                      ))}
                                    </select>
                                    {assignedKey && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setSeparateAssignments((prev) => ({
                                            ...prev,
                                            [q.rowNumber]: "",
                                          }))
                                        }
                                        className="text-foreground-muted hover:text-danger cursor-pointer"
                                        title="Clear image"
                                      >
                                        <X className="h-4 w-4" />
                                      </button>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}

                    <div className="flex justify-end">
                      <Button
                        type="button"
                        isLoading={busy}
                        disabled={
                          hasAttempts ||
                          excelParse.invalidCount > 0 ||
                          excelParse.validCount === 0 ||
                          zipErrors.length > 0 ||
                          Boolean(
                            zipReconciliation &&
                              zipReconciliation.missingReferences.length > 0
                          )
                        }
                        onClick={handleConfirmExcelImport}
                      >
                        <Upload className="h-4 w-4" />
                        <span>
                          Confirm &amp; Import {excelParse.validCount} Question(s)
                        </span>
                      </Button>
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <Button type="button" variant="outline" onClick={() => setStep(2)}>
              <ArrowLeft className="h-4 w-4" />
              <span>Back</span>
            </Button>
            <div className="flex items-center gap-2.5">
              <Button
                type="button"
                variant="outline"
                isLoading={busy}
                disabled={hasAttempts}
                onClick={() => handleSaveManualQuestions(false)}
              >
                <Save className="h-4 w-4" />
                <span>Save Draft</span>
              </Button>
              <Button
                type="button"
                isLoading={busy}
                disabled={hasAttempts}
                onClick={() => handleSaveManualQuestions(true)}
              >
                <span>Save &amp; Continue</span>
                <ArrowRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* STEP 4: SCHEDULE */}
      {step === 4 && (
        <Card>
          <CardHeader>
            <CardTitle>Step 4 — Test Schedule</CardTitle>
            <CardDescription>
              Choose immediate publishing or schedule a start/end window for students
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setPublishTiming("immediate")}
                className={`p-3.5 rounded-xl border text-left cursor-pointer ${
                  publishTiming === "immediate"
                    ? "border-forest bg-forest-soft"
                    : "border-border bg-surface"
                }`}
              >
                <p className="text-sm font-semibold text-foreground">
                  Publish Immediately
                </p>
                <p className="text-xs text-foreground-muted mt-0.5">
                  Students in {selectedBatchObj?.name ?? "the batch"} can attempt right away
                </p>
              </button>
              <button
                type="button"
                onClick={() => setPublishTiming("scheduled")}
                className={`p-3.5 rounded-xl border text-left cursor-pointer ${
                  publishTiming === "scheduled"
                    ? "border-forest bg-forest-soft"
                    : "border-border bg-surface"
                }`}
              >
                <p className="text-sm font-semibold text-foreground flex items-center gap-1.5">
                  <CalendarClock className="h-4 w-4 text-forest" />
                  <span>Scheduled Window</span>
                </p>
                <p className="text-xs text-foreground-muted mt-0.5">
                  Set exact start and end date/time
                </p>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-foreground">
                  Start Date &amp; Time {publishTiming === "scheduled" ? "*" : "(Optional)"}
                </label>
                <input
                  type="datetime-local"
                  value={startsAt}
                  onChange={(e) => setStartsAt(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg bg-surface text-sm border border-border-strong"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-foreground">
                  End Date &amp; Time (Optional)
                </label>
                <input
                  type="datetime-local"
                  value={endsAt}
                  onChange={(e) => setEndsAt(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg bg-surface text-sm border border-border-strong"
                />
              </div>
            </div>

            <div className="flex justify-between pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setStep(testType === "offline_exam" ? 2 : 3)}
              >
                <ArrowLeft className="h-4 w-4" />
                <span>Back</span>
              </Button>
              <Button type="button" onClick={handleStep4Continue}>
                <span>Review &amp; Publish</span>
                <ArrowRight className="h-4 w-4" />
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* STEP 5: REVIEW & PUBLISH */}
      {step === 5 && (
        <Card>
          <CardHeader>
            <CardTitle>Step 5 — Review &amp; Publish</CardTitle>
            <CardDescription>
              Verify all test details, schedule, and answer keys before publishing
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="p-3 rounded-lg border border-border bg-surface-muted/40">
                <p className="text-xs text-foreground-muted">Class &amp; Batch</p>
                <p className="text-sm font-semibold text-foreground mt-0.5">
                  {selectedClassObj?.name ?? "—"} • {selectedBatchObj?.name ?? "—"}
                </p>
              </div>
              <div className="p-3 rounded-lg border border-border bg-surface-muted/40">
                <p className="text-xs text-foreground-muted">Subject</p>
                <p className="text-sm font-semibold text-foreground mt-0.5">
                  {subject}
                  {chapter ? ` (${chapter})` : ""}
                </p>
              </div>
              <div className="p-3 rounded-lg border border-border bg-surface-muted/40">
                <p className="text-xs text-foreground-muted">Questions &amp; Marks</p>
                <p className="text-sm font-semibold text-foreground mt-0.5">
                  {testType === "offline_exam"
                    ? `Offline • ${computedTotalMarks} marks`
                    : `${questions.length} Qs • ${computedTotalMarks} marks`}
                </p>
              </div>
              <div className="p-3 rounded-lg border border-border bg-surface-muted/40">
                <p className="text-xs text-foreground-muted">Duration &amp; Neg.</p>
                <p className="text-sm font-semibold text-foreground mt-0.5">
                  {testType === "offline_exam"
                    ? examDate || "Date TBD"
                    : `${durationMinutes} mins • ${
                        negativeMarkingEnabled ? `-${negativeMarks}` : "No neg."
                      }`}
                </p>
              </div>
            </div>

            {testType === "online_mcq" && questions.length > 0 && (
              <div className="border border-border rounded-xl divide-y divide-border max-h-72 overflow-y-auto">
                {questions.map((q, idx) => (
                  <div key={idx} className="p-3 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-foreground">
                        Q{idx + 1}. {q.question_text}
                      </p>
                      <p className="text-[11px] text-success mt-0.5">
                        Correct: {q.correct_answer} • Marks: {q.marks}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {questions.length === 0 && testType === "online_mcq" && (
              <Alert variant="warning" title="No Questions Added">
                <span className="flex items-center gap-1.5">
                  <AlertTriangle className="h-4 w-4" />
                  Add at least one MCQ question in Step 3 before publishing.
                </span>
              </Alert>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <Button type="button" variant="outline" onClick={() => setStep(4)}>
                <ArrowLeft className="h-4 w-4" />
                <span>Back</span>
              </Button>

              <div className="flex flex-wrap items-center gap-2.5">
                <Button
                  type="button"
                  variant="outline"
                  isLoading={busy}
                  onClick={() => handleFinalAction("draft")}
                >
                  <Save className="h-4 w-4" />
                  <span>Save as Draft</span>
                </Button>
                {publishTiming === "scheduled" && (
                  <Button
                    type="button"
                    variant="outline"
                    isLoading={busy}
                    onClick={() => handleFinalAction("schedule")}
                  >
                    <CalendarClock className="h-4 w-4" />
                    <span>Schedule Test</span>
                  </Button>
                )}
                <Button
                  type="button"
                  isLoading={busy}
                  onClick={() => handleFinalAction("publish")}
                >
                  <Send className="h-4 w-4" />
                  <span>
                    {testType === "offline_exam"
                      ? "Save & Enter Marks"
                      : "Publish Test"}
                  </span>
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
