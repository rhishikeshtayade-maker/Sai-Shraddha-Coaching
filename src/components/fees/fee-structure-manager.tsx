"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Layers, Plus, Search, Users, X } from "lucide-react";
import {
  assignFeeStructureAction,
  createFeeStructureAction,
  toggleFeeStructureStatusAction,
} from "@/lib/actions/fees";
import {
  formatINR,
  generateInstallmentSchedule,
  type InstallmentConfigItem,
} from "@/lib/fees/currency";
import {
  dedupeStudentIds,
  filterStudentsForAssignment,
  selectFilteredStudentIds,
} from "@/lib/fees/structure-selection";
import {
  FEE_FREQUENCIES,
  FEE_FREQUENCY_LABELS,
  type FeeFrequency,
} from "@/lib/validations/fees";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Alert } from "@/components/ui/alert";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { formatClassLabel } from "@/lib/validations/class";

export interface StructureClassItem {
  id: string;
  name: string;
  board: string | null;
  section: string | null;
}

export interface StructureBatchItem {
  id: string;
  name: string;
  class_id: string | null;
}

export interface StructureStudentItem {
  id: string;
  student_code: string;
  full_name: string;
  class_grade: string;
  class_ids: string[];
  batch_ids: string[];
}

export interface ExistingFeeStructureItem {
  id: string;
  name: string;
  class_id: string;
  class_name: string;
  batch_name: string | null;
  subject: string | null;
  total_amount: number;
  payment_frequency: FeeFrequency;
  installment_count: number;
  is_active: boolean;
}

interface FeeStructureManagerProps {
  classes: StructureClassItem[];
  batches: StructureBatchItem[];
  students: StructureStudentItem[];
  structures: ExistingFeeStructureItem[];
}

export function FeeStructureManager({
  classes,
  batches,
  students,
  structures,
}: FeeStructureManagerProps) {
  const router = useRouter();
  const submittingRef = React.useRef(false);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [success, setSuccess] = React.useState<string | null>(null);
  const [deactivatingStructure, setDeactivatingStructure] =
    React.useState<ExistingFeeStructureItem | null>(null);

  // Create form state
  const [name, setName] = React.useState("");
  const [classId, setClassId] = React.useState("");
  const [batchId, setBatchId] = React.useState("");
  const [subject, setSubject] = React.useState("");
  const [totalAmount, setTotalAmount] = React.useState(12000);
  const [frequency, setFrequency] = React.useState<FeeFrequency>("quarterly");
  const [installmentCount, setInstallmentCount] = React.useState(4);
  const [firstDueDate, setFirstDueDate] = React.useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [description, setDescription] = React.useState("");
  const [installments, setInstallments] = React.useState<InstallmentConfigItem[]>(
    () =>
      generateInstallmentSchedule({
        totalAmount: 12000,
        installmentCount: 4,
        frequency: "quarterly",
        firstDueDate: new Date().toISOString().slice(0, 10),
      })
  );

  // Assignment state
  const [assignStructureId, setAssignStructureId] = React.useState(
    structures.find((s) => s.is_active)?.id ?? ""
  );
  const [assignScope, setAssignScope] = React.useState<
    "students" | "class" | "batch"
  >("students");
  const [selectedStudentIds, setSelectedStudentIds] = React.useState<string[]>([]);
  const [studentSearch, setStudentSearch] = React.useState("");
  const [assignClassId, setAssignClassId] = React.useState("");
  const [assignBatchId, setAssignBatchId] = React.useState("");
  const [discountAmount, setDiscountAmount] = React.useState(0);

  const filteredStudents = React.useMemo(
    () => filterStudentsForAssignment(students, studentSearch),
    [students, studentSearch]
  );

  const isFilteringStudents = studentSearch.trim().length > 0;

  const filteredBatches = React.useMemo(
    () => (classId ? batches.filter((b) => b.class_id === classId) : []),
    [batches, classId]
  );

  function rebuildSchedule(
    amt = totalAmount,
    cnt = installmentCount,
    freq = frequency,
    due = firstDueDate
  ) {
    setInstallments(
      generateInstallmentSchedule({
        totalAmount: amt,
        installmentCount: cnt,
        frequency: freq,
        firstDueDate: due,
      })
    );
  }

  async function handleCreateStructure(e: React.FormEvent) {
    e.preventDefault();
    if (submittingRef.current) return;
    submittingRef.current = true;
    setBusy(true);
    setError(null);
    setSuccess(null);

    try {
      const res = await createFeeStructureAction({
        name,
        classId,
        batchId,
        subject,
        totalAmount,
        paymentFrequency: frequency,
        installmentCount: installments.length,
        installments,
        description,
        isActive: true,
      });

      if (!res.success || !res.data) {
        setError(res.error ?? "Failed to create fee structure.");
        return;
      }

      setName("");
      setDescription("");
      setAssignStructureId(res.data.id);
      setSuccess("Fee structure created successfully.");
      router.refresh();
    } catch {
      setError("A network or server error occurred while creating the fee structure.");
    } finally {
      submittingRef.current = false;
      setBusy(false);
    }
  }

  const targetStudentIds = React.useMemo(() => {
    if (assignScope === "students") return dedupeStudentIds(selectedStudentIds);
    if (assignScope === "class" && assignClassId) {
      return dedupeStudentIds(
        students
          .filter((s) => s.class_ids.includes(assignClassId))
          .map((s) => s.id)
      );
    }
    if (assignScope === "batch" && assignBatchId) {
      return dedupeStudentIds(
        students
          .filter((s) => s.batch_ids.includes(assignBatchId))
          .map((s) => s.id)
      );
    }
    return [];
  }, [assignScope, selectedStudentIds, assignClassId, assignBatchId, students]);

  const selectedStructure = structures.find((s) => s.id === assignStructureId);
  const perStudentNet = Math.max(
    (selectedStructure?.total_amount ?? 0) - discountAmount,
    0
  );

  async function handleAssign() {
    if (submittingRef.current) return;
    if (!assignStructureId || targetStudentIds.length === 0) {
      setError("Select a fee structure and at least one student.");
      return;
    }

    const dedupedIds = dedupeStudentIds(targetStudentIds);
    submittingRef.current = true;
    setBusy(true);
    setError(null);
    setSuccess(null);

    try {
      const res = await assignFeeStructureAction({
        feeStructureId: assignStructureId,
        studentIds: dedupedIds,
        discountAmount,
      });

      if (!res.success || !res.data) {
        setError(res.error ?? "Assignment failed.");
        return;
      }

      setSuccess(
        `Assigned fee structure to ${res.data.assigned} student(s) (${res.data.skipped} skipped as duplicate/ineligible).`
      );
      if (assignScope === "students") {
        setSelectedStudentIds([]);
      }
      router.refresh();
    } catch {
      setError("A network or server error occurred while assigning the fee structure.");
    } finally {
      submittingRef.current = false;
      setBusy(false);
    }
  }

  async function handleToggle(structure: ExistingFeeStructureItem, nextActive: boolean) {
    if (submittingRef.current) return;
    submittingRef.current = true;
    setBusy(true);
    setError(null);
    setSuccess(null);

    try {
      const res = await toggleFeeStructureStatusAction(structure.id, nextActive);
      if (!res.success) {
        setError(
          res.error ??
            `Failed to ${nextActive ? "activate" : "deactivate"} fee structure.`
        );
        return;
      }

      if (!nextActive && assignStructureId === structure.id) {
        setAssignStructureId("");
      }

      setSuccess(
        nextActive
          ? `"${structure.name}" has been activated and is now available for assignment.`
          : `"${structure.name}" has been deactivated. Existing assigned fee accounts and payments remain preserved.`
      );
      router.refresh();
    } catch {
      setError(
        `A network or server error occurred while ${
          nextActive ? "activating" : "deactivating"
        } the fee structure.`
      );
    } finally {
      submittingRef.current = false;
      setBusy(false);
      if (!nextActive) {
        setDeactivatingStructure(null);
      }
    }
  }

  return (
    <div className="space-y-6">
      {error && <Alert variant="error">{error}</Alert>}
      {success && <Alert variant="success">{success}</Alert>}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Create Fee Structure */}
        <Card className="lg:col-span-6">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Plus className="h-4 w-4 text-forest" />
              <span>Create Fee Structure</span>
            </CardTitle>
            <CardDescription>
              Configure total fee, frequency, and installment due dates
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleCreateStructure} className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold">Structure Name *</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g., Class 10 Science Annual Fee"
                  className="w-full h-10 px-3 rounded-lg bg-surface text-sm border border-border-strong"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold">Academic Class *</label>
                  <select
                    required
                    value={classId}
                    onChange={(e) => {
                      setClassId(e.target.value);
                      setBatchId("");
                    }}
                    className="w-full h-10 px-3 rounded-lg bg-surface text-sm border border-border-strong"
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
                  <label className="text-xs font-semibold">Batch (Optional)</label>
                  <select
                    value={batchId}
                    onChange={(e) => setBatchId(e.target.value)}
                    disabled={!classId}
                    className="w-full h-10 px-3 rounded-lg bg-surface text-sm border border-border-strong disabled:opacity-60"
                  >
                    <option value="">All batches in class</option>
                    {filteredBatches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold">Total Fee (INR) *</label>
                  <input
                    type="number"
                    min={1}
                    step="0.01"
                    required
                    value={totalAmount}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setTotalAmount(val);
                      rebuildSchedule(val, installmentCount, frequency, firstDueDate);
                    }}
                    className="w-full h-10 px-3 rounded-lg bg-surface text-sm border border-border-strong tabular-nums"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold">Subject / Course</label>
                  <input
                    type="text"
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    placeholder="Optional"
                    className="w-full h-10 px-3 rounded-lg bg-surface text-sm border border-border-strong"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold">Frequency</label>
                  <select
                    value={frequency}
                    onChange={(e) => {
                      const f = e.target.value as FeeFrequency;
                      setFrequency(f);
                      const cnt = f === "one_time" ? 1 : installmentCount;
                      setInstallmentCount(cnt);
                      rebuildSchedule(totalAmount, cnt, f, firstDueDate);
                    }}
                    className="w-full h-10 px-2.5 rounded-lg bg-surface text-xs border border-border-strong"
                  >
                    {FEE_FREQUENCIES.map((f) => (
                      <option key={f} value={f}>
                        {FEE_FREQUENCY_LABELS[f]}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold">Installments</label>
                  <input
                    type="number"
                    min={1}
                    max={24}
                    value={installmentCount}
                    onChange={(e) => {
                      const c = Math.max(1, Math.min(24, Number(e.target.value)));
                      setInstallmentCount(c);
                      rebuildSchedule(totalAmount, c, frequency, firstDueDate);
                    }}
                    className="w-full h-10 px-3 rounded-lg bg-surface text-sm border border-border-strong"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold">First Due Date</label>
                  <input
                    type="date"
                    value={firstDueDate}
                    onChange={(e) => {
                      setFirstDueDate(e.target.value);
                      rebuildSchedule(
                        totalAmount,
                        installmentCount,
                        frequency,
                        e.target.value
                      );
                    }}
                    className="w-full h-10 px-2.5 rounded-lg bg-surface text-xs border border-border-strong"
                  />
                </div>
              </div>

              {/* Editable Installment Schedule */}
              <div className="border border-border rounded-lg divide-y divide-border max-h-48 overflow-y-auto">
                {installments.map((inst, idx) => (
                  <div
                    key={inst.installment_number}
                    className="p-2.5 flex items-center justify-between gap-2 text-xs"
                  >
                    <span className="font-semibold w-16">
                      #{inst.installment_number}
                    </span>
                    <input
                      type="number"
                      step="0.01"
                      value={inst.amount}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setInstallments((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, amount: val } : item
                          )
                        );
                      }}
                      className="w-28 h-8 px-2 rounded border border-border-strong bg-surface tabular-nums"
                    />
                    <input
                      type="date"
                      value={inst.due_date}
                      onChange={(e) => {
                        const val = e.target.value;
                        setInstallments((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, due_date: val } : item
                          )
                        );
                      }}
                      className="h-8 px-2 rounded border border-border-strong bg-surface"
                    />
                  </div>
                ))}
              </div>

              <Button type="submit" isLoading={busy} className="w-full">
                Create Fee Structure
              </Button>
            </form>
          </CardContent>
        </Card>

        {/* Assign Fee Structure */}
        <Card className="lg:col-span-6">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Users className="h-4 w-4 text-forest" />
              <span>Assign Fee Structure</span>
            </CardTitle>
            <CardDescription>
              Assign to individual students, a class, or a batch (duplicates prevented)
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold">Fee Structure *</label>
              <select
                value={assignStructureId}
                onChange={(e) => setAssignStructureId(e.target.value)}
                className="w-full h-10 px-3 rounded-lg bg-surface text-sm border border-border-strong"
              >
                <option value="">Select fee structure...</option>
                {structures
                  .filter((s) => s.is_active)
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} — {formatINR(s.total_amount)}
                    </option>
                  ))}
              </select>
            </div>

            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { key: "students", label: "Select Students" },
                  { key: "class", label: "Entire Class" },
                  { key: "batch", label: "Entire Batch" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setAssignScope(tab.key)}
                  className={`py-2 px-2 rounded-lg text-xs font-semibold border cursor-pointer ${
                    assignScope === tab.key
                      ? "bg-forest text-white border-forest"
                      : "bg-surface text-foreground-secondary border-border"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {assignScope === "students" && (
              <div className="space-y-2">
                <div className="relative">
                  <Search
                    className="h-4 w-4 text-foreground-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={studentSearch}
                    onChange={(e) => setStudentSearch(e.target.value)}
                    placeholder="Search by student name, code, or class..."
                    aria-label="Search students to assign"
                    className="w-full h-9 pl-9 pr-8 rounded-lg bg-surface text-xs border border-border-strong"
                  />
                  {isFilteringStudents && (
                    <button
                      type="button"
                      onClick={() => setStudentSearch("")}
                      aria-label="Clear student search"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-foreground-muted hover:text-foreground cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-foreground-secondary font-medium">
                    Selected: <strong>{selectedStudentIds.length}</strong>
                    {isFilteringStudents && (
                      <span className="text-foreground-muted">
                        {" "}
                        • Showing {filteredStudents.length} of {students.length}
                      </span>
                    )}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={busy || filteredStudents.length === 0}
                      onClick={() =>
                        setSelectedStudentIds((prev) =>
                          selectFilteredStudentIds(prev, filteredStudents)
                        )
                      }
                    >
                      {isFilteringStudents
                        ? `Select All Filtered (${filteredStudents.length})`
                        : `Select All (${filteredStudents.length})`}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={busy || selectedStudentIds.length === 0}
                      onClick={() => setSelectedStudentIds([])}
                    >
                      Clear All
                    </Button>
                  </div>
                </div>

                {isFilteringStudents && (
                  <p className="text-[11px] text-foreground-muted">
                    Select All applies only to the currently filtered students. Existing
                    selections outside this search are preserved.
                  </p>
                )}

                <div className="border border-border rounded-lg max-h-48 overflow-y-auto divide-y divide-border">
                  {students.length === 0 ? (
                    <p className="px-3 py-4 text-xs text-foreground-muted text-center">
                      No students available to assign.
                    </p>
                  ) : filteredStudents.length === 0 ? (
                    <p className="px-3 py-4 text-xs text-foreground-muted text-center">
                      No students match &ldquo;{studentSearch.trim()}&rdquo;.
                    </p>
                  ) : (
                    filteredStudents.map((stu) => {
                      const checked = selectedStudentIds.includes(stu.id);
                      return (
                        <label
                          key={stu.id}
                          className="px-3 py-2 flex items-center justify-between gap-2 text-xs cursor-pointer hover:bg-surface-muted/40"
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) => {
                                if (e.target.checked) {
                                  setSelectedStudentIds((prev) =>
                                    dedupeStudentIds([...prev, stu.id])
                                  );
                                } else {
                                  setSelectedStudentIds((prev) =>
                                    prev.filter((id) => id !== stu.id)
                                  );
                                }
                              }}
                              className="h-4 w-4 accent-forest shrink-0"
                            />
                            <span className="font-medium truncate">{stu.full_name}</span>
                          </span>
                          <span className="font-mono text-foreground-muted shrink-0">
                            {stu.student_code}
                          </span>
                        </label>
                      );
                    })
                  )}
                </div>
              </div>
            )}

            {assignScope === "class" && (
              <select
                value={assignClassId}
                onChange={(e) => setAssignClassId(e.target.value)}
                className="w-full h-10 px-3 rounded-lg bg-surface text-sm border border-border-strong"
              >
                <option value="">Select academic class...</option>
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {formatClassLabel(c)}
                  </option>
                ))}
              </select>
            )}

            {assignScope === "batch" && (
              <select
                value={assignBatchId}
                onChange={(e) => setAssignBatchId(e.target.value)}
                className="w-full h-10 px-3 rounded-lg bg-surface text-sm border border-border-strong"
              >
                <option value="">Select batch...</option>
                {batches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            )}

            <div className="space-y-1.5">
              <label className="text-xs font-semibold">
                Discount per Student (INR, Optional)
              </label>
              <input
                type="number"
                min={0}
                value={discountAmount}
                onChange={(e) => setDiscountAmount(Number(e.target.value))}
                className="w-full h-10 px-3 rounded-lg bg-surface text-sm border border-border-strong tabular-nums"
              />
            </div>

            {/* Bulk Assignment Preview */}
            <div className="p-3 rounded-lg bg-sage-soft/50 border border-sage-border text-xs space-y-1">
              <p className="font-semibold text-foreground">Assignment Preview</p>
              <p className="text-foreground-secondary">
                Students selected: <strong>{targetStudentIds.length}</strong> • Net
                fee per student: <strong>{formatINR(perStudentNet)}</strong> • Total
                assigned:{" "}
                <strong>{formatINR(perStudentNet * targetStudentIds.length)}</strong>
              </p>
            </div>

            <Button
              type="button"
              isLoading={busy}
              disabled={!assignStructureId || targetStudentIds.length === 0}
              onClick={handleAssign}
              className="w-full"
            >
              Confirm &amp; Assign Fee Structure
            </Button>
          </CardContent>
        </Card>
      </div>

      {/* Existing Structures List */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Layers className="h-4 w-4 text-forest" />
            <span>Existing Fee Structures ({structures.length})</span>
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0 divide-y divide-border">
          {structures.length === 0 ? (
            <p className="p-6 text-sm text-foreground-muted">
              No fee structures created yet.
            </p>
          ) : (
            structures.map((s) => (
              <div
                key={s.id}
                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div>
                  <p className="text-sm font-semibold text-foreground">{s.name}</p>
                  <p className="text-xs text-foreground-muted">
                    {s.class_name}
                    {s.batch_name ? ` • ${s.batch_name}` : ""} •{" "}
                    {FEE_FREQUENCY_LABELS[s.payment_frequency]} ({s.installment_count}{" "}
                    installment{s.installment_count === 1 ? "" : "s"})
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-sm font-bold tabular-nums">
                    {formatINR(s.total_amount)}
                  </span>
                  <Badge variant={s.is_active ? "success" : "default"}>
                    {s.is_active ? "Active" : "Inactive"}
                  </Badge>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() => {
                      if (s.is_active) {
                        setDeactivatingStructure(s);
                      } else {
                        void handleToggle(s, true);
                      }
                    }}
                  >
                    {s.is_active ? "Deactivate" : "Activate"}
                  </Button>
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      <ConfirmDialog
        open={Boolean(deactivatingStructure)}
        variant="danger"
        title="Deactivate Fee Structure"
        description={
          deactivatingStructure
            ? `Are you sure you want to deactivate "${deactivatingStructure.name}"? Deactivating prevents it from being assigned to new students. Existing assigned student fee accounts, installments, and payment records will remain unchanged. You can reactivate it at any time.`
            : ""
        }
        confirmLabel="Deactivate"
        cancelLabel="Cancel"
        isLoading={busy && Boolean(deactivatingStructure)}
        onCancel={() => {
          if (!busy) setDeactivatingStructure(null);
        }}
        onConfirm={() => {
          if (deactivatingStructure) {
            void handleToggle(deactivatingStructure, false);
          }
        }}
      />
    </div>
  );
}
