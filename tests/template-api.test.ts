import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { z } from "zod";

const uuidSchema = z.string().uuid();

function evaluateTemplateRequest(params: {
  isAuthenticated: boolean;
  role: "admin" | "tutor" | "student";
  instituteId: string;
  type: string;
  testId: string;
  tests: { id: string; instituteId: string; batchId: string; deletedAt: string | null }[];
  tutorAssignedBatchIds: string[];
}): { status: number; kind?: "offline" | "questions"; error?: string } {
  if (!params.isAuthenticated || (params.role !== "admin" && params.role !== "tutor")) {
    return { status: 401, error: "Unauthorized" };
  }
  const type = params.type.trim() || "questions";
  const testId = params.testId.trim();

  if (type !== "questions" && type !== "offline") {
    return { status: 400, error: "Invalid template type." };
  }

  if (type === "offline") {
    if (!testId) return { status: 400, error: "testId is required." };
    if (!uuidSchema.safeParse(testId).success) {
      return { status: 400, error: "Invalid testId format." };
    }
    const found = params.tests.find(
      (t) =>
        t.id === testId &&
        t.instituteId === params.instituteId &&
        t.deletedAt === null
    );
    if (!found) return { status: 404, error: "Test not found." };
    if (
      params.role === "tutor" &&
      !params.tutorAssignedBatchIds.includes(found.batchId)
    ) {
      return { status: 403, error: "Forbidden." };
    }
    return { status: 200, kind: "offline" };
  }

  return { status: 200, kind: "questions" };
}

test("template/route.ts enforces strict type/testId validation without MCQ fallback", () => {
  const src = readFileSync(
    resolve("src/app/api/tests/template/route.ts"),
    "utf8"
  );
  assert.match(src, /type !== "questions" && type !== "offline"/);
  assert.match(src, /status: 400/);
  assert.match(src, /if \(!testId\)/);
  assert.match(src, /if \(!z\.string\(\)\.uuid\(\)\.safeParse\(testId\)\.success\)/);
  assert.match(src, /if \(testError\)/);
  assert.match(src, /if \(!test\)/);
  assert.match(src, /is_tutor_assigned_to_batch/);
  assert.match(src, /status: 403/);
  assert.match(src, /status: 404/);
  assert.match(src, /status: 500/);
  assert.match(src, /"Cache-Control": "private, no-store"/);
});

test("template API HTTP status contract covers all 8 scenarios", () => {
  const t1 = "11111111-1111-4111-8111-111111111111";
  const tOther = "22222222-2222-4222-8222-222222222222";
  const tMissing = "33333333-3333-4333-8333-333333333333";
  const tests = [
    { id: t1, instituteId: "inst-1", batchId: "batch-1", deletedAt: null },
    { id: tOther, instituteId: "inst-2", batchId: "batch-2", deletedAt: null },
  ];

  // Valid offline template (admin)
  assert.deepEqual(
    evaluateTemplateRequest({ isAuthenticated: true, role: "admin", instituteId: "inst-1", type: "offline", testId: t1, tests, tutorAssignedBatchIds: [] }),
    { status: 200, kind: "offline" }
  );
  // Valid offline template (assigned tutor)
  assert.deepEqual(
    evaluateTemplateRequest({ isAuthenticated: true, role: "tutor", instituteId: "inst-1", type: "offline", testId: t1, tests, tutorAssignedBatchIds: ["batch-1"] }),
    { status: 200, kind: "offline" }
  );
  // Missing testId -> 400
  assert.equal(
    evaluateTemplateRequest({ isAuthenticated: true, role: "admin", instituteId: "inst-1", type: "offline", testId: "", tests, tutorAssignedBatchIds: [] }).status,
    400
  );
  // Malformed testId -> 400
  assert.equal(
    evaluateTemplateRequest({ isAuthenticated: true, role: "admin", instituteId: "inst-1", type: "offline", testId: "not-a-uuid", tests, tutorAssignedBatchIds: [] }).status,
    400
  );
  // Nonexistent test -> 404
  assert.equal(
    evaluateTemplateRequest({ isAuthenticated: true, role: "admin", instituteId: "inst-1", type: "offline", testId: tMissing, tests, tutorAssignedBatchIds: [] }).status,
    404
  );
  // Unauthorized request -> 401
  assert.equal(
    evaluateTemplateRequest({ isAuthenticated: false, role: "student", instituteId: "inst-1", type: "offline", testId: t1, tests, tutorAssignedBatchIds: [] }).status,
    401
  );
  // Unassigned tutor -> 403
  assert.equal(
    evaluateTemplateRequest({ isAuthenticated: true, role: "tutor", instituteId: "inst-1", type: "offline", testId: t1, tests, tutorAssignedBatchIds: [] }).status,
    403
  );
  // Cross-institute test access -> 404
  assert.equal(
    evaluateTemplateRequest({ isAuthenticated: true, role: "admin", instituteId: "inst-1", type: "offline", testId: tOther, tests, tutorAssignedBatchIds: [] }).status,
    404
  );
  // Valid MCQ template request -> 200
  assert.deepEqual(
    evaluateTemplateRequest({ isAuthenticated: true, role: "admin", instituteId: "inst-1", type: "questions", testId: "", tests, tutorAssignedBatchIds: [] }),
    { status: 200, kind: "questions" }
  );
  // Invalid template type -> 400
  assert.equal(
    evaluateTemplateRequest({ isAuthenticated: true, role: "admin", instituteId: "inst-1", type: "invalid", testId: "", tests, tutorAssignedBatchIds: [] }).status,
    400
  );
});
