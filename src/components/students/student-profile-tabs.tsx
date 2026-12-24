"use client";

import * as React from "react";
import Link from "next/link";
import { formatDateIST } from "@/lib/date-format";
import {
  User,
  GraduationCap,
  ClipboardCheck,
  FileSpreadsheet,
  IndianRupee,
  Clock,
  ArrowUpRight,
  CheckCircle2,
  XCircle,
  AlertCircle,
  CalendarClock,
  Download,
  Receipt,
} from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Alert } from "@/components/ui/alert";
import { EmptyState } from "@/components/ui/empty-state";
import { formatINR } from "@/lib/fees/currency";
import {
  PAYMENT_METHOD_LABELS,
  type PaymentMethod,
} from "@/lib/validations/fees";
import { DAY_LABELS, formatTime12h } from "@/lib/validations/batch";
import {
  EMPTY_ATTENDANCE_TAB_DATA,
  EMPTY_FEES_TAB_DATA,
  EMPTY_TESTS_TAB_DATA,
  type StudentAttendanceTabData,
  type StudentFeesTabData,
  type StudentTestsTabData,
} from "@/lib/students/profile-tabs-data";
import type { Student } from "@/types/database";

export interface EnrolledBatchItem {
  id: string;
  name: string;
  class_grade: string;
  subject_name: string;
  days_of_week: string[];
  start_time: string;
  end_time: string;
  room: string | null;
  enrolled_at: string;
}

interface StudentProfileTabsProps {
  student: Student;
  enrolledBatches: EnrolledBatchItem[];
  attendanceData?: StudentAttendanceTabData;
  testsData?: StudentTestsTabData;
  feesData?: StudentFeesTabData;
}

type TabKey = "overview" | "batches" | "attendance" | "tests" | "fees";

const TABS: { key: TabKey; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { key: "overview", label: "Overview", icon: User },
  { key: "batches", label: "Batches", icon: GraduationCap },
  { key: "attendance", label: "Attendance", icon: ClipboardCheck },
  { key: "tests", label: "Tests", icon: FileSpreadsheet },
  { key: "fees", label: "Fees", icon: IndianRupee },
];

export function StudentProfileTabs({
  student,
  enrolledBatches,
  attendanceData = EMPTY_ATTENDANCE_TAB_DATA,
  testsData = EMPTY_TESTS_TAB_DATA,
  feesData = EMPTY_FEES_TAB_DATA,
}: StudentProfileTabsProps) {
  const [activeTab, setActiveTab] = React.useState<TabKey>("overview");

  return (
    <div className="space-y-4">
      {/* Tab Bar */}
      <div
        role="tablist"
        aria-label="Student profile sections"
        className="flex items-center gap-1 overflow-x-auto border-b border-border pb-px"
      >
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setActiveTab(tab.key)}
              className={`inline-flex items-center gap-2 px-3.5 py-2.5 text-sm font-medium border-b-2 whitespace-nowrap transition-colors cursor-pointer ${
                isActive
                  ? "border-forest text-forest"
                  : "border-transparent text-foreground-muted hover:text-foreground"
              }`}
            >
              <Icon className="h-4 w-4" aria-hidden="true" />
              <span>{tab.label}</span>
              {tab.key === "batches" && (
                <Badge variant="sage" className="px-1.5 py-0 text-[11px]">
                  {enrolledBatches.length}
                </Badge>
              )}
              {tab.key === "attendance" && !attendanceData.error && attendanceData.totalClasses > 0 && (
                <Badge variant="sage" className="px-1.5 py-0 text-[11px]">
                  {attendanceData.totalClasses}
                </Badge>
              )}
              {tab.key === "tests" && !testsData.error && testsData.publishedCount > 0 && (
                <Badge variant="sage" className="px-1.5 py-0 text-[11px]">
                  {testsData.publishedCount}
                </Badge>
              )}
              {tab.key === "fees" && !feesData.error && feesData.accounts.length > 0 && (
                <Badge
                  variant={feesData.outstandingBalance > 0 ? "warning" : "sage"}
                  className="px-1.5 py-0 text-[11px]"
                >
                  {feesData.outstandingBalance > 0 ? "Due" : "Paid"}
                </Badge>
              )}
            </button>
          );
        })}
      </div>

      {/* Tab Panels */}
      {activeTab === "overview" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Card>
            <CardContent className="p-5 space-y-4">
              <h3 className="text-sm font-semibold text-foreground border-b border-border pb-2">
                Academic &amp; Personal Information
              </h3>
              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-3 text-sm">
                <div>
                  <dt className="text-xs text-foreground-muted">Student ID</dt>
                  <dd className="font-mono font-medium text-foreground mt-0.5">
                    {student.student_code}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-foreground-muted">Class / Grade</dt>
                  <dd className="font-medium text-foreground mt-0.5">
                    {student.class_grade}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-foreground-muted">School</dt>
                  <dd className="text-foreground mt-0.5">
                    {student.school || "—"}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-foreground-muted">Admission Date</dt>
                  <dd className="text-foreground mt-0.5">
                    {formatDateIST(student.admission_date)}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-foreground-muted">Student Phone</dt>
                  <dd className="text-foreground mt-0.5">
                    {student.student_phone || "—"}
                  </dd>
                </div>
              </dl>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-5 space-y-4">
              <h3 className="text-sm font-semibold text-foreground border-b border-border pb-2">
                Parent / Guardian &amp; Notes
              </h3>
              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-3 text-sm">
                <div>
                  <dt className="text-xs text-foreground-muted">Parent / Guardian</dt>
                  <dd className="font-medium text-foreground mt-0.5">
                    {student.parent_name}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-foreground-muted">Parent Phone</dt>
                  <dd className="font-medium text-foreground mt-0.5">
                    {student.parent_phone}
                  </dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="text-xs text-foreground-muted">Parent Email</dt>
                  <dd className="text-foreground mt-0.5">
                    {student.parent_email || "—"}
                  </dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="text-xs text-foreground-muted">Address</dt>
                  <dd className="text-foreground mt-0.5">
                    {student.address || "—"}
                  </dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="text-xs text-foreground-muted">Notes</dt>
                  <dd className="text-foreground-secondary mt-0.5 whitespace-pre-line">
                    {student.notes || "No notes added."}
                  </dd>
                </div>
              </dl>
            </CardContent>
          </Card>
        </div>
      )}

      {activeTab === "batches" && (
        <Card>
          <CardContent className="p-5">
            {enrolledBatches.length === 0 ? (
              <EmptyState
                icon={GraduationCap}
                title="Not enrolled in any batch yet"
                description="Assign this student to a batch from the Batches module to include them in class schedules and attendance."
                actionLabel="Browse Batches"
                actionHref="/batches"
              />
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {enrolledBatches.map((batch) => (
                  <Link
                    key={batch.id}
                    href={`/batches/${batch.id}`}
                    className="block p-4 rounded-lg border border-border hover:border-sage-border hover:bg-surface-muted/40 transition-colors"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-semibold text-foreground">
                          {batch.name}
                        </p>
                        <p className="text-xs text-foreground-muted mt-0.5">
                          {batch.subject_name} • {batch.class_grade}
                        </p>
                      </div>
                      <ArrowUpRight className="h-4 w-4 text-forest shrink-0" />
                    </div>
                    <div className="flex flex-wrap items-center gap-2 mt-3 text-xs text-foreground-secondary">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3.5 w-3.5 text-sage" />
                        {formatTime12h(batch.start_time)} – {formatTime12h(batch.end_time)}
                      </span>
                      <span>•</span>
                      <span>
                        {batch.days_of_week.map((d) => DAY_LABELS[d] ?? d).join(", ")}
                      </span>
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
      )}

      {activeTab === "attendance" && (
        <div className="space-y-4">
          {attendanceData.error ? (
            <Alert variant="error" title="Unable to load attendance history">
              {attendanceData.error}
            </Alert>
          ) : (
            <>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <Card>
                  <CardContent className="p-4">
                    <p className="text-xs text-foreground-muted">Total Classes</p>
                    <p className="text-2xl font-bold text-foreground tabular-nums mt-1">
                      {attendanceData.totalClasses}
                    </p>
                  </CardContent>
                </Card>
                <Card>
                  <CardContent className="p-4">
                    <p className="text-xs text-success font-medium flex items-center gap-1">
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Present</span>
                    </p>
                    <p className="text-2xl font-bold text-success tabular-nums mt-1">
                      {attendanceData.presentCount}
                    </p>
                  </CardContent>
                </Card>
                <Card>
                  <CardContent className="p-4">
                    <p className="text-xs text-danger font-medium flex items-center gap-1">
                      <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Absent</span>
                    </p>
                    <p className="text-2xl font-bold text-danger tabular-nums mt-1">
                      {attendanceData.absentCount}
                    </p>
                  </CardContent>
                </Card>
                <Card>
                  <CardContent className="p-4">
                    <p className="text-xs text-foreground-muted">Attendance Rate</p>
                    <p className="text-2xl font-bold text-foreground tabular-nums mt-1">
                      {attendanceData.attendancePercentage !== null
                        ? `${attendanceData.attendancePercentage}%`
                        : "—"}
                    </p>
                  </CardContent>
                </Card>
              </div>

              <Card>
                <CardContent className="p-5">
                  {attendanceData.records.length === 0 ? (
                    <EmptyState
                      icon={ClipboardCheck}
                      title="No attendance recorded yet"
                      description="Daily attendance records for this student will appear here once attendance sessions are marked for their batches."
                      actionLabel="Open Attendance"
                      actionHref="/admin/attendance"
                    />
                  ) : (
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2 border-b border-border pb-2">
                        <h3 className="text-sm font-semibold text-foreground">
                          Recent Attendance History ({attendanceData.records.length})
                        </h3>
                        <Link
                          href="/admin/attendance"
                          className="text-xs font-medium text-forest hover:underline inline-flex items-center gap-1"
                        >
                          <span>View All</span>
                          <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </Link>
                      </div>
                      <div className="divide-y divide-border border border-border rounded-lg">
                        {attendanceData.records.map((rec) => (
                          <div
                            key={rec.id}
                            className="p-3.5 flex items-center justify-between gap-3"
                          >
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-foreground truncate">
                                {rec.batchName}
                              </p>
                              <p className="text-xs text-foreground-muted">
                                {rec.subjectName} • {formatDateIST(rec.date)}
                              </p>
                            </div>
                            <Badge
                              variant={rec.status === "present" ? "success" : "danger"}
                            >
                              {rec.status === "present" ? "Present" : "Absent"}
                            </Badge>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>
            </>
          )}
        </div>
      )}

      {activeTab === "tests" && (
        <div className="space-y-4">
          {testsData.error ? (
            <Alert variant="error" title="Unable to load test results">
              {testsData.error}
            </Alert>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <Card>
                  <CardContent className="p-4">
                    <p className="text-xs text-foreground-muted">Published Results</p>
                    <p className="text-2xl font-bold text-foreground tabular-nums mt-1">
                      {testsData.publishedCount}
                    </p>
                  </CardContent>
                </Card>
                <Card>
                  <CardContent className="p-4">
                    <p className="text-xs text-foreground-muted">Passed</p>
                    <p className="text-2xl font-bold text-success tabular-nums mt-1">
                      {testsData.passedCount}
                    </p>
                  </CardContent>
                </Card>
                <Card>
                  <CardContent className="p-4">
                    <p className="text-xs text-foreground-muted">Average Score</p>
                    <p className="text-2xl font-bold text-foreground tabular-nums mt-1">
                      {testsData.averagePercentage !== null
                        ? `${testsData.averagePercentage}%`
                        : "—"}
                    </p>
                  </CardContent>
                </Card>
              </div>

              <Card>
                <CardContent className="p-5">
                  {testsData.results.length === 0 ? (
                    <EmptyState
                      icon={FileSpreadsheet}
                      title="No published test results yet"
                      description="Only published test results appear here. Unpublished tests and answer keys are intentionally hidden."
                      actionLabel="Browse Tests"
                      actionHref="/admin/tests"
                    />
                  ) : (
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2 border-b border-border pb-2">
                        <h3 className="text-sm font-semibold text-foreground">
                          Published Test Results ({testsData.results.length})
                        </h3>
                        <Link
                          href="/admin/tests"
                          className="text-xs font-medium text-forest hover:underline inline-flex items-center gap-1"
                        >
                          <span>All Tests</span>
                          <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </Link>
                      </div>
                      <div className="divide-y divide-border border border-border rounded-lg">
                        {testsData.results.map((item) => (
                          <div
                            key={item.id}
                            className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                          >
                            <div className="min-w-0">
                              <Link
                                href={`/admin/tests/${item.testId}`}
                                className="text-sm font-semibold text-foreground hover:text-forest transition-colors truncate block"
                              >
                                {item.title}
                              </Link>
                              <p className="text-xs text-foreground-muted mt-0.5">
                                {item.subject} •{" "}
                                {item.testType === "offline_exam"
                                  ? "Offline Examination"
                                  : "Online MCQ"}{" "}
                                • {formatDateIST(item.testDate)}
                              </p>
                            </div>
                            <div className="flex items-center gap-2.5 shrink-0">
                              <span className="text-sm font-bold text-foreground tabular-nums">
                                {item.obtainedMarks} / {item.totalMarks} ({item.percentage}%)
                              </span>
                              <Badge
                                variant={
                                  item.resultStatus === "pass" ? "success" : "danger"
                                }
                              >
                                {item.resultStatus.toUpperCase()}
                              </Badge>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>
            </>
          )}
        </div>
      )}

      {activeTab === "fees" && (
        <div className="space-y-4">
          {feesData.error ? (
            <Alert variant="error" title="Unable to load fee details">
              {feesData.error}
            </Alert>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <Card>
                  <CardContent className="p-4">
                    <p className="text-xs font-medium uppercase tracking-wider text-foreground-muted">
                      Total Assigned
                    </p>
                    <p className="mt-1 text-2xl font-bold text-foreground tabular-nums">
                      {formatINR(feesData.totalAssigned)}
                    </p>
                  </CardContent>
                </Card>
                <Card>
                  <CardContent className="p-4">
                    <p className="text-xs font-medium uppercase tracking-wider text-foreground-muted">
                      Total Paid
                    </p>
                    <p className="mt-1 text-2xl font-bold text-forest tabular-nums">
                      {formatINR(feesData.totalPaid)}
                    </p>
                  </CardContent>
                </Card>
                <Card>
                  <CardContent className="p-4">
                    <p className="text-xs font-medium uppercase tracking-wider text-foreground-muted">
                      Outstanding Balance
                    </p>
                    <p
                      className={`mt-1 text-2xl font-bold tabular-nums ${
                        feesData.outstandingBalance > 0 ? "text-warning" : "text-forest"
                      }`}
                    >
                      {formatINR(feesData.outstandingBalance)}
                    </p>
                    {feesData.overdueInstallmentCount > 0 && (
                      <p className="mt-1 text-xs text-danger flex items-center gap-1">
                        <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
                        {feesData.overdueInstallmentCount} overdue installment
                        {feesData.overdueInstallmentCount === 1 ? "" : "s"}
                      </p>
                    )}
                  </CardContent>
                </Card>
              </div>

              {feesData.accounts.length === 0 ? (
                <Card>
                  <CardContent className="p-5">
                    <EmptyState
                      icon={IndianRupee}
                      title="No fee accounts assigned yet"
                      description="Assign a fee structure to this student from the Fees module to track installments and payments."
                      actionLabel="Manage Fee Structures"
                      actionHref="/admin/fees/structures"
                    />
                  </CardContent>
                </Card>
              ) : (
                <>
                  <Card>
                    <CardContent className="p-5 space-y-3">
                      <div className="flex items-center justify-between gap-2 border-b border-border pb-2">
                        <h3 className="text-sm font-semibold text-foreground">
                          Fee Structures ({feesData.accounts.length})
                        </h3>
                        <Link
                          href="/admin/fees/students"
                          className="text-xs font-medium text-forest hover:underline inline-flex items-center gap-1"
                        >
                          <span>Student Fees</span>
                          <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </Link>
                      </div>
                      <div className="divide-y divide-border border border-border rounded-lg">
                        {feesData.accounts.map((acc) => (
                          <div
                            key={acc.id}
                            className="p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                          >
                            <div>
                              <div className="flex items-center gap-2 flex-wrap">
                                <p className="text-sm font-semibold text-foreground">
                                  {acc.structureName}
                                </p>
                                {acc.subject && <Badge variant="default">{acc.subject}</Badge>}
                                <Badge
                                  variant={
                                    acc.status === "paid"
                                      ? "success"
                                      : acc.status === "partially_paid"
                                      ? "warning"
                                      : "default"
                                  }
                                >
                                  {acc.status.replace("_", " ")}
                                </Badge>
                              </div>
                              <p className="mt-1 text-xs text-foreground-muted">
                                Total: {formatINR(acc.totalAmount)}
                                {acc.discountAmount > 0 &&
                                  ` • Discount: ${formatINR(acc.discountAmount)}`}
                                {` • Payable: ${formatINR(acc.finalAmount)}`}
                              </p>
                            </div>
                            <div className="flex items-center gap-5 text-sm shrink-0">
                              <div>
                                <span className="text-[11px] text-foreground-muted block">
                                  Paid
                                </span>
                                <span className="font-semibold text-forest tabular-nums">
                                  {formatINR(acc.paidAmount)}
                                </span>
                              </div>
                              <div>
                                <span className="text-[11px] text-foreground-muted block">
                                  Balance
                                </span>
                                <span className="font-semibold text-foreground tabular-nums">
                                  {formatINR(acc.balanceAmount)}
                                </span>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </CardContent>
                  </Card>

                  {feesData.installments.length > 0 && (
                    <Card>
                      <CardContent className="p-5 space-y-3">
                        <h3 className="text-sm font-semibold text-foreground border-b border-border pb-2 flex items-center gap-2">
                          <CalendarClock className="h-4 w-4 text-forest" aria-hidden="true" />
                          <span>Installments ({feesData.installments.length})</span>
                        </h3>
                        <div className="divide-y divide-border border border-border rounded-lg">
                          {feesData.installments.map((inst) => (
                            <div
                              key={inst.id}
                              className="px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2"
                            >
                              <div>
                                <p className="text-sm font-medium text-foreground">
                                  Installment #{inst.installmentNumber}
                                </p>
                                <p className="text-xs text-foreground-muted">
                                  Due: {formatDateIST(inst.dueDate)}
                                </p>
                              </div>
                              <div className="flex items-center gap-3">
                                <div className="text-right text-sm">
                                  <span className="font-semibold text-foreground tabular-nums">
                                    {formatINR(inst.amountDue)}
                                  </span>
                                  {inst.amountPaid > 0 && inst.amountDue > inst.amountPaid && (
                                    <span className="block text-xs text-foreground-muted tabular-nums">
                                      Paid: {formatINR(inst.amountPaid)}
                                    </span>
                                  )}
                                </div>
                                <Badge
                                  variant={
                                    inst.status === "paid"
                                      ? "success"
                                      : inst.isOverdue
                                      ? "danger"
                                      : inst.status === "partial"
                                      ? "warning"
                                      : "default"
                                  }
                                >
                                  {inst.isOverdue ? "Overdue" : inst.status}
                                </Badge>
                              </div>
                            </div>
                          ))}
                        </div>
                      </CardContent>
                    </Card>
                  )}

                  <Card>
                    <CardContent className="p-5 space-y-3">
                      <h3 className="text-sm font-semibold text-foreground border-b border-border pb-2 flex items-center gap-2">
                        <Receipt className="h-4 w-4 text-forest" aria-hidden="true" />
                        <span>Payment History ({feesData.payments.length})</span>
                      </h3>
                      {feesData.payments.length === 0 ? (
                        <p className="text-sm text-foreground-muted">
                          No payments have been recorded for this student yet.
                        </p>
                      ) : (
                        <div className="divide-y divide-border border border-border rounded-lg">
                          {feesData.payments.map((pmt) => {
                            const methodLabel =
                              PAYMENT_METHOD_LABELS[pmt.paymentMethod as PaymentMethod] ??
                              pmt.paymentMethod;
                            return (
                              <div
                                key={pmt.id}
                                className="p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                              >
                                <div>
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <span className="font-semibold text-foreground tabular-nums">
                                      {formatINR(pmt.amount)}
                                    </span>
                                    <Badge
                                      variant={
                                        pmt.status === "confirmed"
                                          ? "success"
                                          : pmt.status === "reversed"
                                          ? "danger"
                                          : "warning"
                                      }
                                    >
                                      {pmt.status}
                                    </Badge>
                                    <span className="text-xs text-foreground-muted">
                                      {methodLabel}
                                    </span>
                                  </div>
                                  <p className="mt-1 text-xs text-foreground-muted">
                                    {formatDateIST(pmt.paymentDate)}
                                    {pmt.receiptNumber && ` • Receipt: ${pmt.receiptNumber}`}
                                    {pmt.transactionReference &&
                                      ` • Ref: ${pmt.transactionReference}`}
                                  </p>
                                </div>
                                {pmt.hasDownloadableReceipt && (
                                  <a
                                    href={`/api/fees/receipts/${pmt.id}/pdf`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-medium text-foreground hover:bg-surface-muted transition-colors self-start sm:self-auto"
                                  >
                                    <Download className="h-3.5 w-3.5 text-forest" aria-hidden="true" />
                                    <span>Receipt PDF</span>
                                  </a>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </CardContent>
                  </Card>
                </>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
