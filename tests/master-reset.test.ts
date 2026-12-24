import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

test("master reset RPC migration enforces strict admin auth, confirmation phrase, institute scoping, and FK-safe delete order", () => {
  const sql = fs.readFileSync(
    path.resolve("supabase/migrations/20261224000006_master_reset_institute_rpc.sql"),
    "utf8"
  );

  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.master_reset_institute_data\(/);
  assert.match(sql, /SECURITY DEFINER/);
  assert.match(sql, /SET search_path = public/);
  assert.match(sql, /v_caller_role IS DISTINCT FROM 'admin'/);
  assert.match(sql, /v_caller_active IS DISTINCT FROM TRUE/);
  assert.match(sql, /trim\(COALESCE\(p_confirmation, ''\)\) <> 'RESET ALL DATA'/);
  assert.match(sql, /AND NOT \(id = v_caller_id AND role = 'admin'\)/);
  assert.match(sql, /UPDATE public\.fee_settings[\s\S]*next_receipt_sequence = 1/);
  assert.match(sql, /REVOKE ALL ON FUNCTION public\.master_reset_institute_data\(TEXT\) FROM PUBLIC, anon, authenticated;/);
  assert.match(sql, /GRANT EXECUTE ON FUNCTION public\.master_reset_institute_data\(TEXT\) TO authenticated;/);

  // Verify FK-safe order (child tables deleted before parent tables)
  const orderChecks: [string, string][] = [
    ["DELETE FROM public.payment_receipts", "DELETE FROM public.payments"],
    ["DELETE FROM public.payment_allocations", "DELETE FROM public.payments"],
    ["DELETE FROM public.payments", "DELETE FROM public.student_fee_accounts"],
    ["DELETE FROM public.fee_installments", "DELETE FROM public.student_fee_accounts"],
    ["DELETE FROM public.student_fee_accounts", "DELETE FROM public.fee_structures"],
    ["DELETE FROM public.attendance_records", "DELETE FROM public.attendance_sessions"],
    ["DELETE FROM public.test_answers", "DELETE FROM public.test_attempts"],
    ["DELETE FROM public.test_results", "DELETE FROM public.tests"],
    ["DELETE FROM public.test_questions", "DELETE FROM public.tests"],
    ["DELETE FROM public.batch_students", "DELETE FROM public.students"],
    ["DELETE FROM public.batch_students", "DELETE FROM public.batches"],
    ["DELETE FROM public.batches", "DELETE FROM public.classes"],
    ["DELETE FROM public.students", "DELETE FROM public.profiles"],
  ];

  for (const [child, parent] of orderChecks) {
    const childIdx = sql.indexOf(child);
    const parentIdx = sql.indexOf(parent);
    assert.ok(childIdx > -1, `Missing ${child}`);
    assert.ok(parentIdx > -1, `Missing ${parent}`);
    assert.ok(childIdx < parentIdx, `${child} must run before ${parent}`);
  }

  // Must NEVER delete institutes or drop tables
  assert.doesNotMatch(sql, /DELETE FROM public\.institutes/i);
  assert.doesNotMatch(sql, /\bDROP TABLE\b|\bTRUNCATE\b/i);
});

test("masterResetInstituteDataAction enforces admin auth, exact confirmation phrase, and layout revalidation", () => {
  const src = fs.readFileSync(
    path.resolve("src/lib/actions/settings.ts"),
    "utf8"
  );

  assert.match(src, /"use server"/);
  assert.match(src, /getAuthorizedAdminForAction\(\)/);
  assert.match(src, /requireAdminWithInstitute\(\)/);
  assert.match(src, /val === "RESET ALL DATA"/);
  assert.match(src, /master_reset_institute_data/);
  assert.match(src, /revalidatePath\("\/", "layout"\)/);
  assert.match(src, /42883/);
  assert.match(src, /PGRST202/);
});

test("MasterResetDangerZone is rendered on /settings/institute with typed confirmation modal", () => {
  const page = fs.readFileSync(
    path.resolve("src/app/(dashboard)/settings/institute/page.tsx"),
    "utf8"
  );
  const comp = fs.readFileSync(
    path.resolve("src/components/settings/master-reset-danger-zone.tsx"),
    "utf8"
  );

  assert.match(page, /requireAdminWithInstitute\(\)/);
  assert.match(page, /<MasterResetDangerZone/);
  assert.match(comp, /CONFIRMATION_PHRASE = "RESET ALL DATA"/);
  assert.match(comp, /useModalAccessibility/);
  assert.match(comp, /role="alertdialog"/);
  assert.match(comp, /masterResetInstituteDataAction/);
});
