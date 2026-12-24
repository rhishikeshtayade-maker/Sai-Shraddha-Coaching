import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { sanitizeRedirectPath } from "../src/lib/auth/redirect";
import { canUserCreateInstitute } from "../src/lib/auth/onboarding-guard";
import { escapeCsvCell } from "../src/lib/csv";
import { studentFormSchema } from "../src/lib/validations/student";
import {
  MAX_QUESTION_IMAGE_BYTES,
  validateQuestionImageBytes,
} from "../src/lib/tests/image-security";
import nextConfig from "../next.config";

test("M-3: sanitizeRedirectPath blocks protocol-relative, backslash, encoded, and external URLs", () => {
  assert.equal(sanitizeRedirectPath("//evil.com", "/dashboard"), "/dashboard");
  assert.equal(sanitizeRedirectPath("///evil.com", "/dashboard"), "/dashboard");
  assert.equal(sanitizeRedirectPath("/\\evil.com", "/dashboard"), "/dashboard");
  assert.equal(sanitizeRedirectPath("/%2f/evil.com", "/dashboard"), "/dashboard");
  assert.equal(sanitizeRedirectPath("/%2F%2Fevil.com", "/dashboard"), "/dashboard");
  assert.equal(sanitizeRedirectPath("/%5cevil.com", "/dashboard"), "/dashboard");
  assert.equal(sanitizeRedirectPath("%2f%2fevil.com", "/dashboard"), "/dashboard");
  assert.equal(
    sanitizeRedirectPath("https://evil.com/phish", "/admin/dashboard"),
    "/admin/dashboard"
  );
  assert.equal(
    sanitizeRedirectPath("javascript:alert(1)", "/student/dashboard"),
    "/student/dashboard"
  );
  assert.equal(sanitizeRedirectPath("/admin\r\nLocation: //evil.com"), "/dashboard");
  assert.equal(sanitizeRedirectPath(""), "/dashboard");
  assert.equal(sanitizeRedirectPath(null, "/admin/dashboard"), "/admin/dashboard");

  // Legitimate relative paths are preserved
  assert.equal(
    sanitizeRedirectPath("/admin/tests?status=draft#top", "/admin/dashboard"),
    "/admin/tests?status=draft#top"
  );
});

test("M-5: image upload route checks file.size against MAX_QUESTION_IMAGE_BYTES before arrayBuffer()", () => {
  const uploadSource = readFileSync(
    resolve("src/app/api/tests/[id]/images/upload/route.ts"),
    "utf8"
  );
  const sizeCheckIndex = uploadSource.indexOf("file.size > MAX_QUESTION_IMAGE_BYTES");
  const arrayBufferIndex = uploadSource.indexOf("file.arrayBuffer()");
  assert.ok(sizeCheckIndex !== -1, "Expected file.size pre-check");
  assert.ok(arrayBufferIndex !== -1, "Expected file.arrayBuffer()");
  assert.ok(
    sizeCheckIndex < arrayBufferIndex,
    "file.size must be checked before buffering file.arrayBuffer() into memory"
  );

  // Oversized byte array is also rejected by validateQuestionImageBytes
  const oversized = new Uint8Array(MAX_QUESTION_IMAGE_BYTES + 1);
  const res = validateQuestionImageBytes({
    filename: "large.png",
    declaredMime: "image/png",
    bytes: oversized,
  });
  assert.equal(res.valid, false);
});

test("M-1 & M-2: offline marks template and updateTestDetailsAction enforce tutor batch assignment", () => {
  const templateSource = readFileSync(
    resolve("src/app/api/tests/template/route.ts"),
    "utf8"
  );
  assert.match(templateSource, /is_tutor_assigned_to_batch/);
  assert.match(templateSource, /"Cache-Control": "private, no-store"/);

  const testsActionsSource = readFileSync(
    resolve("src/lib/actions/tests.ts"),
    "utf8"
  );
  assert.match(
    testsActionsSource,
    /updateTestDetailsAction[\s\S]*assertBatchClassAndTutorOwnership/
  );
});

test("M-6: next.config.ts defines security headers and sensitive routes set private, no-store", async () => {
  assert.equal(typeof nextConfig.headers, "function");
  const headerRules = await nextConfig.headers!();
  assert.ok(headerRules.length > 0);
  const map = new Map(headerRules[0].headers.map((h) => [h.key, h.value]));

  assert.equal(map.get("X-Frame-Options"), "DENY");
  assert.equal(map.get("X-Content-Type-Options"), "nosniff");
  assert.equal(map.get("Referrer-Policy"), "strict-origin-when-cross-origin");
  assert.ok(map.get("Permissions-Policy")?.includes("camera=()"));
  const csp = map.get("Content-Security-Policy") ?? "";
  assert.ok(csp.includes("frame-ancestors 'none'"));
  assert.ok(csp.includes("https://*.supabase.co"));
  assert.ok(csp.includes("https://fonts.googleapis.com"));

  for (const routeFile of [
    "src/app/api/admin/classes/[id]/export/route.ts",
    "src/app/api/tests/[id]/images/signed-url/route.ts",
    "src/app/api/tests/template/route.ts",
    "src/app/api/fees/receipts/[paymentId]/pdf/route.ts",
    "src/app/api/fees/reports/export/route.ts",
  ]) {
    const content = readFileSync(resolve(routeFile), "utf8");
    assert.match(content, /private, no-store/, `${routeFile} must set private, no-store`);
  }
});

test("L-1: escapeCsvCell neutralizes spreadsheet formula injection", () => {
  assert.equal(escapeCsvCell("=CMD()"), "'=CMD()");
  assert.equal(escapeCsvCell("+1234"), "'+1234");
  assert.equal(escapeCsvCell("-1+1"), "'-1+1");
  assert.equal(escapeCsvCell("@SUM(A1:A2)"), "'@SUM(A1:A2)");
  assert.equal(escapeCsvCell("\tcmd"), "'\tcmd");
  assert.equal(escapeCsvCell("=A1,B1"), `"'=A1,B1"`);
  assert.equal(escapeCsvCell("Normal Name"), "Normal Name");
});

test("L-4: studentFormSchema restricts photoUrl to http/https schemes", () => {
  const base = {
    fullName: "Aarav Sharma",
    classGrade: "Class 10",
    parentName: "Rajesh Sharma",
    parentPhone: "9876543210",
    admissionDate: "2026-12-01",
    status: "active" as const,
  };
  assert.equal(
    studentFormSchema.safeParse({ ...base, photoUrl: "javascript:alert(1)" }).success,
    false
  );
  assert.equal(
    studentFormSchema.safeParse({ ...base, photoUrl: "data:text/html,<script>" }).success,
    false
  );
  assert.equal(
    studentFormSchema.safeParse({ ...base, photoUrl: "https://example.com/p.jpg" }).success,
    true
  );
});

test("Migration 001: rejects student, tutor, and parent onboarding while allowing pending/admin", () => {
  for (const blocked of ["student", "tutor", "parent"]) {
    assert.equal(
      canUserCreateInstitute({ accountIntent: blocked, profileRole: "pending" }).allowed,
      false,
      `accountIntent=${blocked} must be rejected`
    );
    assert.equal(
      canUserCreateInstitute({ accountIntent: null, profileRole: blocked }).allowed,
      false,
      `profileRole=${blocked} must be rejected`
    );
  }

  assert.equal(
    canUserCreateInstitute({ accountIntent: undefined, profileRole: "pending" }).allowed,
    true
  );
  assert.equal(
    canUserCreateInstitute({ accountIntent: "admin", profileRole: "pending" }).allowed,
    true
  );
  assert.equal(
    canUserCreateInstitute({ accountIntent: null, profileRole: "admin" }).allowed,
    true
  );

  const sql001 = readFileSync(
    resolve("supabase/migrations/20261220000001_security_hardening.sql"),
    "utf8"
  );
  assert.match(sql001, /v_account_intent IN \('student', 'tutor', 'parent'\)/);
  assert.match(
    sql001,
    /v_caller_role IS NULL OR v_caller_role NOT IN \('pending', 'admin'\)/
  );
  assert.match(
    sql001,
    /REVOKE ALL ON FUNCTION public\.auth_user_is_active\(\) FROM PUBLIC, anon, authenticated;/
  );
});

test("Migration 005 (L-7): student test_answers RLS blocks unpublished submitted answers", () => {
  function canStudentReadTestAnswer(params: {
    attemptStatus: "in_progress" | "submitted" | "auto_submitted";
    resultPublishedAt: string | null;
  }): boolean {
    return params.attemptStatus === "in_progress" || params.resultPublishedAt !== null;
  }

  // Before submission (in_progress): allowed for exam resume
  assert.equal(
    canStudentReadTestAnswer({ attemptStatus: "in_progress", resultPublishedAt: null }),
    true
  );
  // After submission, before publication: denied
  assert.equal(
    canStudentReadTestAnswer({ attemptStatus: "submitted", resultPublishedAt: null }),
    false
  );
  assert.equal(
    canStudentReadTestAnswer({ attemptStatus: "auto_submitted", resultPublishedAt: null }),
    false
  );
  // After publication: allowed
  assert.equal(
    canStudentReadTestAnswer({
      attemptStatus: "submitted",
      resultPublishedAt: "2026-12-20T00:00:00Z",
    }),
    true
  );

  const sql005 = readFileSync(
    resolve("supabase/migrations/20261220000005_restrict_unpublished_test_answers.sql"),
    "utf8"
  );
  assert.match(sql005, /ta\.status = 'in_progress'/);
  assert.match(sql005, /tr\.attempt_id = ta\.id/);
  assert.match(sql005, /tr\.published_at IS NOT NULL/);
});
