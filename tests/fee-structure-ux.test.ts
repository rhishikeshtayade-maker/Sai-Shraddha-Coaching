import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  dedupeStudentIds,
  filterStudentsForAssignment,
  selectFilteredStudentIds,
  type AssignableStudent,
} from "../src/lib/fees/structure-selection";

const SAMPLE_STUDENTS: AssignableStudent[] = [
  {
    id: "stu-1",
    student_code: "SSC-2026-001",
    full_name: "Aarav Deshmukh",
    class_grade: "Class 10",
  },
  {
    id: "stu-2",
    student_code: "SSC-2026-002",
    full_name: "Diya Kulkarni",
    class_grade: "Class 10",
  },
  {
    id: "stu-3",
    student_code: "SSC-2026-003",
    full_name: "Rohan Patil",
    class_grade: "Class 9",
  },
  {
    id: "stu-4",
    student_code: "SSC-2026-004",
    full_name: "Sneha Joshi",
    class_grade: "Class 12",
  },
];

const MANAGER_PATH = path.resolve(
  process.cwd(),
  "src/components/fees/fee-structure-manager.tsx"
);
const FEES_ACTION_PATH = path.resolve(process.cwd(), "src/lib/actions/fees.ts");

test("filterStudentsForAssignment returns all students for empty or whitespace query", () => {
  assert.equal(filterStudentsForAssignment(SAMPLE_STUDENTS, "").length, 4);
  assert.equal(filterStudentsForAssignment(SAMPLE_STUDENTS, "   ").length, 4);
});

test("filterStudentsForAssignment matches name, student_code, and class_grade case-insensitively", () => {
  const byName = filterStudentsForAssignment(SAMPLE_STUDENTS, "aarav");
  assert.deepEqual(
    byName.map((s) => s.id),
    ["stu-1"]
  );

  const byCode = filterStudentsForAssignment(SAMPLE_STUDENTS, "2026-003");
  assert.deepEqual(
    byCode.map((s) => s.id),
    ["stu-3"]
  );

  const byGrade = filterStudentsForAssignment(SAMPLE_STUDENTS, "  class 10 ");
  assert.deepEqual(
    byGrade.map((s) => s.id),
    ["stu-1", "stu-2"]
  );

  const noMatch = filterStudentsForAssignment(SAMPLE_STUDENTS, "nonexistent");
  assert.deepEqual(noMatch, []);
});

test("selectFilteredStudentIds selects only filtered set while preserving existing selections and preventing duplicates", () => {
  // User previously selected Rohan (Class 9)
  const initialSelection = ["stu-3"];

  // Filter to Class 10 (Aarav, Diya) and select all filtered
  const filtered = filterStudentsForAssignment(SAMPLE_STUDENTS, "Class 10");
  const merged = selectFilteredStudentIds(initialSelection, filtered);

  assert.deepEqual(merged, ["stu-3", "stu-1", "stu-2"]);

  // Selecting all filtered again must not duplicate IDs
  const mergedAgain = selectFilteredStudentIds(merged, filtered);
  assert.deepEqual(mergedAgain, ["stu-3", "stu-1", "stu-2"]);
});

test("dedupeStudentIds removes duplicates and empty values while preserving order", () => {
  assert.deepEqual(
    dedupeStudentIds(["stu-1", "stu-2", "stu-1", "", "stu-3", "stu-2"]),
    ["stu-1", "stu-2", "stu-3"]
  );
});

test("FeeStructureManager requires ConfirmDialog before deactivating and prevents double submission", () => {
  const source = fs.readFileSync(MANAGER_PATH, "utf8");

  assert.match(source, /import\s+\{\s*ConfirmDialog\s*\}\s+from\s+"@\/components\/ui\/confirm-dialog"/);
  assert.match(source, /setDeactivatingStructure\(s\)/);
  assert.match(source, /title="Deactivate Fee Structure"/);
  assert.match(source, /variant="danger"/);
  assert.match(source, /Existing assigned student fee accounts, installments, and payment records will remain unchanged/);
  assert.match(source, /onCancel=\{\(\) => \{\s*if \(!busy\) setDeactivatingStructure\(null\);\s*\}\}/);
  assert.match(source, /onConfirm=\{\(\) => \{\s*if \(deactivatingStructure\) \{\s*void handleToggle\(deactivatingStructure, false\);\s*\}\s*\}\}/);

  // Submission mutex + try/catch/finally around actions
  assert.match(source, /const submittingRef = React\.useRef\(false\)/);
  assert.match(source, /if \(submittingRef\.current\) return;/);
  assert.match(source, /if \(!res\.success\)/);
  assert.match(source, /setError\(/);
  assert.match(source, /setSuccess\(/);

  // Must not discard toggleFeeStructureStatusAction result
  assert.doesNotMatch(source, /await toggleFeeStructureStatusAction\([^;]+;\s*setBusy\(false\);/);
});

test("FeeStructureManager includes student search, Select All Filtered, Clear All, and selected count", () => {
  const source = fs.readFileSync(MANAGER_PATH, "utf8");

  assert.match(source, /filterStudentsForAssignment\(students, studentSearch\)/);
  assert.match(source, /selectFilteredStudentIds\(prev, filteredStudents\)/);
  assert.match(source, /Select All Filtered \(\$\{filteredStudents\.length\}\)/);
  assert.match(source, /Clear All/);
  assert.match(source, /Selected:\s*<strong>\{selectedStudentIds\.length\}<\/strong>/);
  assert.match(source, /No students match/);
  assert.match(source, /No students available to assign\./);
  assert.match(source, /dedupeStudentIds\(selectedStudentIds\)/);
});

test("assignFeeStructureAction and toggleFeeStructureStatusAction enforce admin auth, institute isolation, and deduplication", () => {
  const source = fs.readFileSync(FEES_ACTION_PATH, "utf8");

  // Deduplication before RPC call
  assert.match(source, /const uniqueStudentIds = Array\.from\(new Set\(parsed\.data\.studentIds\)\);/);
  assert.match(source, /p_student_ids:\s*uniqueStudentIds/);

  // Authorization and explicit error handling in toggleFeeStructureStatusAction
  assert.match(source, /export async function toggleFeeStructureStatusAction/);
  assert.match(source, /const auth = await getAuthorizedAdminForAction\(\);\s*if \(!auth\.ok\) return \{ success: false, error: auth\.error \};/);
  assert.match(source, /\.eq\("institute_id", auth\.instituteId\)/);
});
