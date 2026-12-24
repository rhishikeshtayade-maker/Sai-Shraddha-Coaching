import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { requireTeacherPortal } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import {
  TestWizard,
  type WizardBatchOption,
  type WizardClassOption,
} from "@/components/tests/test-wizard";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Create Test — Teacher Portal",
};

export default async function TeacherCreateTestPage() {
  const ctx = await requireTeacherPortal();
  const supabase = await createClient();

  const [{ data: classRows }, { data: batchRows }] = await Promise.all([
    supabase
      .from("classes")
      .select("id, name, board, section")
      .eq("institute_id", ctx.institute.id)
      .eq("status", "active")
      .is("deleted_at", null)
      .order("name", { ascending: true }),
    // RLS ensures teachers only see batches they are assigned to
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
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-foreground">
              Create New Test
            </h1>
            <p className="text-sm text-foreground-muted mt-0.5">
              Complete the 5-step wizard to configure, add questions (manual or Excel + images), schedule, and publish
            </p>
          </div>
          <Link
            href="/teacher/tests"
            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md text-xs font-medium text-foreground-secondary hover:bg-surface-muted border border-border bg-surface self-start sm:self-auto"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>All Tests</span>
          </Link>
        </div>

        <TestWizard
          classes={classes}
          batches={batches}
          basePath="/teacher/tests"
        />
    </div>
  );
}
