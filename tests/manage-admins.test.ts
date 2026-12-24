import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(process.cwd());

test("manage admins migration enforces least-privilege SECURITY DEFINER checks without touching parent tables", () => {
  const sql = fs.readFileSync(
    path.join(root, "supabase/migrations/20261224000002_manage_institute_admins_rpc.sql"),
    "utf8"
  );

  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.promote_user_to_institute_admin\(p_email TEXT\)/);
  assert.match(sql, /SECURITY DEFINER/);
  assert.match(sql, /SET search_path = public/);
  assert.match(sql, /v_caller_role IS DISTINCT FROM 'admin'/);
  assert.match(sql, /v_caller_active IS DISTINCT FROM TRUE/);
  assert.match(sql, /v_caller_institute_id IS NULL/);
  assert.match(sql, /v_target\.id = v_caller_id/);
  assert.match(sql, /v_target\.institute_id <> v_caller_institute_id/);
  assert.match(sql, /v_target\.role IS DISTINCT FROM 'pending'/);
  assert.match(sql, /INSERT INTO public\.audit_logs/);
  assert.match(
    sql,
    /REVOKE ALL ON FUNCTION public\.promote_user_to_institute_admin\(TEXT\) FROM PUBLIC, anon, authenticated;/
  );
  assert.match(
    sql,
    /GRANT EXECUTE ON FUNCTION public\.promote_user_to_institute_admin\(TEXT\) TO authenticated;/
  );

  // Must not contain destructive SQL or touch parent tables
  assert.doesNotMatch(sql, /\bDROP\b|\bTRUNCATE\b|\bDELETE FROM\b/i);
  assert.doesNotMatch(sql, /parent_student_links|\bpublic\.parents\b/i);
});

test("promoteUserToAdminAction enforces admin authorization, email validation, self-protection, and migration fallback", () => {
  const source = fs.readFileSync(
    path.join(root, "src/lib/actions/admins.ts"),
    "utf8"
  );

  assert.match(source, /"use server"/);
  assert.match(source, /getAuthorizedAdminForAction\(\)/);
  assert.match(source, /requireAdminWithInstitute\(\)/);
  assert.match(source, /targetEmail === callerEmail/);
  assert.match(source, /promote_user_to_institute_admin/);
  assert.match(source, /42883/);
  assert.match(source, /PGRST202/);
  assert.match(source, /revalidatePath\("\/settings\/institute"\)/);
});

test("institute settings page protects route with requireAdminWithInstitute and renders ManageAdminsSection", () => {
  const page = fs.readFileSync(
    path.join(root, "src/app/(dashboard)/settings/institute/page.tsx"),
    "utf8"
  );
  const component = fs.readFileSync(
    path.join(root, "src/components/settings/manage-admins-section.tsx"),
    "utf8"
  );

  assert.match(page, /requireAdminWithInstitute\(\)/);
  assert.match(page, /\.eq\("institute_id", institute\.id\)/);
  assert.match(page, /\.eq\("role", "admin"\)/);
  assert.match(page, /<ManageAdminsSection/);

  assert.match(component, /"use client"/);
  assert.match(component, /promoteUserToAdminAction/);
  assert.match(component, /formatDateIST/);
  assert.match(component, /pendingRef/);
});
