"use client";

import * as React from "react";
import Link from "next/link";
import {
  User,
  GraduationCap,
  ClipboardCheck,
  FileSpreadsheet,
  IndianRupee,
  Clock,
  ArrowUpRight,
} from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { DAY_LABELS, formatTime12h } from "@/lib/validations/batch";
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
                    {new Date(student.admission_date).toLocaleDateString("en-IN", {
                      dateStyle: "medium",
                    })}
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
        <Card>
          <CardContent className="p-5">
            <EmptyState
              icon={ClipboardCheck}
              title="Attendance history coming in Phase 3"
              description="Daily attendance records, percentage calculations, and monthly attendance reports for this student will appear here."
              secondaryNote="Phase 3: Timetable & Attendance"
            />
          </CardContent>
        </Card>
      )}

      {activeTab === "tests" && (
        <Card>
          <CardContent className="p-5">
            <EmptyState
              icon={FileSpreadsheet}
              title="Test results coming in Phase 4"
              description="Subject-wise marks, percentages, class rank comparisons, and published test reports will appear here."
              secondaryNote="Phase 4: Tests & Results"
            />
          </CardContent>
        </Card>
      )}

      {activeTab === "fees" && (
        <Card>
          <CardContent className="p-5">
            <EmptyState
              icon={IndianRupee}
              title="Fee ledger coming in Phase 5"
              description="Monthly fee schedules, payment receipts, partial payment balances, and due reminders will appear here."
              secondaryNote="Phase 5: Fees & Payments"
            />
          </CardContent>
        </Card>
      )}
    </div>
  );
}
