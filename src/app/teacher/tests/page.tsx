import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, FileSpreadsheet, Plus } from "lucide-react";
import { requireTeacherPortal } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { formatClassLabel } from "@/lib/validations/class";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Tests & Results — Teacher Portal",
};

interface TeacherTestsPageProps {
  searchParams: Promise<{ status?: string }>;
}

const TABS = [
  { key: "all", label: "All Tests" },
  { key: "draft", label: "Drafts" },
  { key: "scheduled", label: "Scheduled" },
  { key: "published", label: "Published" },
  { key: "completed", label: "Completed" },
] as const;

export default async function TeacherTestsPage({
  searchParams,
}: TeacherTestsPageProps) {
  const ctx = await requireTeacherPortal();
  const supabase = await createClient();
  const params = await searchParams;
  const activeTab = (params.status ?? "all").trim();

  // RLS ensures teachers only see tests for their assigned batches
  const { data: testRows } = await supabase
    .from("tests")
    .select(
      `
      id,
      title,
      subject,
      chapter,
      test_type,
      status,
      total_questions,
      total_marks,
      duration_minutes,
      starts_at,
      result_published_at,
      classes ( name, board, section ),
      batches ( name )
    `
    )
    .eq("institute_id", ctx.institute.id)
    .is("deleted_at", null)
    .order("created_at", { ascending: false });

  const tests = (testRows ?? []).filter((t) =>
    activeTab === "all" ? true : t.status === activeTab
  );

  return (
    <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-foreground">
              Tests &amp; Results
            </h1>
            <p className="text-sm text-foreground-muted mt-0.5">
              Create MCQ tests, import Excel/ZIP questions, grade attempts, and publish results
            </p>
          </div>
          <Link
            href="/teacher/tests/new"
            className="inline-flex items-center justify-center gap-2 h-10 px-4 rounded-lg bg-forest text-white text-sm font-medium hover:bg-forest-hover transition-colors w-full sm:w-auto"
          >
            <Plus className="h-4 w-4" />
            <span>Create Test</span>
          </Link>
        </div>

        {/* Status Filter Tabs */}
        <div className="flex flex-wrap gap-2">
          {TABS.map((tab) => {
            const isActive = activeTab === tab.key;
            return (
              <Link
                key={tab.key}
                href={
                  tab.key === "all"
                    ? "/teacher/tests"
                    : `/teacher/tests?status=${tab.key}`
                }
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                  isActive
                    ? "bg-forest text-white border-forest"
                    : "bg-surface text-foreground-secondary border-border hover:bg-surface-muted"
                }`}
              >
                {tab.label}
              </Link>
            );
          })}
        </div>

        {tests.length === 0 ? (
          <Card>
            <CardContent className="p-6">
              <EmptyState
                icon={FileSpreadsheet}
                title="No tests found"
                description="Create an online MCQ test or offline examination for your assigned batches."
                actionLabel="Create Test"
                actionHref="/teacher/tests/new"
              />
            </CardContent>
          </Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {tests.map((t) => {
              const cls = Array.isArray(t.classes) ? t.classes[0] : t.classes;
              const batch = Array.isArray(t.batches) ? t.batches[0] : t.batches;
              return (
                <Card key={t.id} className="hover:border-forest/40 transition-colors">
                  <CardContent className="p-5 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h2 className="text-base font-semibold text-foreground truncate">
                          {t.title}
                        </h2>
                        <p className="text-xs text-foreground-muted mt-0.5">
                          {cls ? formatClassLabel(cls) : "Class"} •{" "}
                          {batch?.name ?? "Batch"} • {t.subject}
                        </p>
                      </div>
                      <Badge
                        variant={
                          t.status === "published"
                            ? "success"
                            : t.status === "scheduled"
                            ? "sage"
                            : "default"
                        }
                      >
                        {t.status}
                      </Badge>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-xs text-foreground-secondary">
                      <Badge variant="default">
                        {t.test_type === "online_mcq"
                          ? "Online MCQ"
                          : "Offline Exam"}
                      </Badge>
                      <span>
                        {t.test_type === "online_mcq"
                          ? `${t.total_questions} Qs • ${t.total_marks} marks • ${t.duration_minutes}m`
                          : `Max ${t.total_marks} marks`}
                      </span>
                    </div>

                    <div className="pt-2 border-t border-border flex items-center justify-between">
                      <span className="text-xs text-foreground-muted">
                        {t.result_published_at
                          ? "Results Published"
                          : "Results Unpublished"}
                      </span>
                      <Link
                        href={`/teacher/tests/${t.id}`}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-forest hover:underline"
                      >
                        <span>Manage &amp; Results</span>
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
    </div>
  );
}
