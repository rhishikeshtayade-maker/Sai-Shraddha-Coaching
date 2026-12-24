import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { requireAdminWithInstitute } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/page-header";
import {
  TestWizard,
  type WizardBatchOption,
  type WizardClassOption,
} from "@/components/tests/test-wizard";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Create Test",
};

export default async function AdminCreateTestPage() {
  const ctx = await requireAdminWithInstitute();
  const supabase = await createClient();

  const [{ data: classRows }, { data: batchRows }] = await Promise.all([
    supabase
      .from("classes")
      .select("id, name, board, section")
      .eq("institute_id", ctx.institute.id)
      .eq("status", "active")
      .is("deleted_at", null)
      .order("name", { ascending: true }),
    supabase
      .from("batches")
      .select("id, name, class_id, subjects ( name )")
      .eq("institute_id", ctx.institute.id)
      .eq("status", "active")
      .is("deleted_at", null)
      .order("name", { ascending: true }),
  ]);

  const classes: WizardClassOption[] = (classRows ?? []).map((c) => ({
    id: c.id,
    name: c.name,
    board: c.board,
    section: c.section,
  }));

  const batches: WizardBatchOption[] = (batchRows ?? []).map((b) => {
    const subj = Array.isArray(b.subjects) ? b.subjects[0] : b.subjects;
    return {
      id: b.id,
      name: b.name,
      class_id: b.class_id,
      subject_name: (subj?.name as string | undefined) ?? null,
    };
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Create New Test"
        description="Configure an online MCQ test or offline examination for any class and batch."
        actions={
          <Link
            href="/admin/tests"
            className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg text-sm font-medium bg-surface border border-border-strong text-foreground hover:bg-surface-muted transition-colors"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Back to Tests</span>
          </Link>
        }
      />

      <TestWizard
        classes={classes}
        batches={batches}
        basePath="/admin/tests"
      />
    </div>
  );
}
