import type { Metadata } from "next";
import { requireAdminWithInstitute } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/page-header";
import { FeesNav } from "@/components/fees/fees-nav";
import {
  FeeStructureManager,
  type ExistingFeeStructureItem,
  type StructureBatchItem,
  type StructureClassItem,
  type StructureStudentItem,
} from "@/components/fees/fee-structure-manager";
import type { FeeFrequency } from "@/lib/validations/fees";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Fee Structures",
};

export default async function AdminFeeStructuresPage() {
  const ctx = await requireAdminWithInstitute();
  const supabase = await createClient();

  const [
    { data: classRows },
    { data: batchRows },
    { data: studentRows },
    { data: classEnrollRows },
    { data: batchEnrollRows },
    { data: structureRows },
  ] = await Promise.all([
    supabase
      .from("classes")
      .select("id, name, board, section")
      .eq("institute_id", ctx.institute.id)
      .eq("status", "active")
      .is("deleted_at", null)
      .order("name", { ascending: true }),
    supabase
      .from("batches")
      .select("id, name, class_id")
      .eq("institute_id", ctx.institute.id)
      .eq("status", "active")
      .is("deleted_at", null)
      .order("name", { ascending: true }),
    supabase
      .from("students")
      .select("id, student_code, full_name, class_grade")
      .eq("institute_id", ctx.institute.id)
      .is("deleted_at", null)
      .neq("status", "archived")
      .order("full_name", { ascending: true }),
    supabase
      .from("class_students")
      .select("student_id, class_id")
      .eq("institute_id", ctx.institute.id)
      .eq("status", "active"),
    supabase
      .from("batch_students")
      .select("student_id, batch_id")
      .eq("institute_id", ctx.institute.id)
      .eq("status", "active"),
    supabase
      .from("fee_structures")
      .select(
        "id, name, class_id, subject, total_amount, payment_frequency, installment_count, is_active, classes ( name ), batches ( name )"
      )
      .eq("institute_id", ctx.institute.id)
      .order("created_at", { ascending: false }),
  ]);

  const classMap = new Map<string, string[]>();
  for (const r of classEnrollRows ?? []) {
    const arr = classMap.get(r.student_id) ?? [];
    arr.push(r.class_id);
    classMap.set(r.student_id, arr);
  }

  const batchMap = new Map<string, string[]>();
  for (const r of batchEnrollRows ?? []) {
    const arr = batchMap.get(r.student_id) ?? [];
    arr.push(r.batch_id);
    batchMap.set(r.student_id, arr);
  }

  const classes: StructureClassItem[] = (classRows ?? []).map((c) => ({
    id: c.id,
    name: c.name,
    board: c.board,
    section: c.section,
  }));

  const batches: StructureBatchItem[] = (batchRows ?? []).map((b) => ({
    id: b.id,
    name: b.name,
    class_id: b.class_id,
  }));

  const students: StructureStudentItem[] = (studentRows ?? []).map((s) => ({
    id: s.id,
    student_code: s.student_code,
    full_name: s.full_name,
    class_grade: s.class_grade,
    class_ids: classMap.get(s.id) ?? [],
    batch_ids: batchMap.get(s.id) ?? [],
  }));

  const structures: ExistingFeeStructureItem[] = (structureRows ?? []).map(
    (fs) => {
      const cls = Array.isArray(fs.classes) ? fs.classes[0] : fs.classes;
      const bat = Array.isArray(fs.batches) ? fs.batches[0] : fs.batches;
      return {
        id: fs.id,
        name: fs.name,
        class_id: fs.class_id,
        class_name: cls?.name ?? "Class",
        batch_name: bat?.name ?? null,
        subject: fs.subject,
        total_amount: Number(fs.total_amount),
        payment_frequency: fs.payment_frequency as FeeFrequency,
        installment_count: fs.installment_count,
        is_active: fs.is_active,
      };
    }
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Fee Structures"
        description="Create flexible fee schedules and assign them to students, classes, or batches."
      />
      <FeesNav />
      <FeeStructureManager
        classes={classes}
        batches={batches}
        students={students}
        structures={structures}
      />
    </div>
  );
}
