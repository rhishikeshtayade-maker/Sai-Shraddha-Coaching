import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  formatDateIST,
  formatDateTimeIST,
  getTodayIsoDateIST,
} from "../src/lib/date-format";

test("formatDateIST handles timestamps near midnight UTC and midnight IST accurately", () => {
  // 2026-12-22T20:00:00Z is 2026-12-23 01:30 IST
  assert.equal(formatDateIST("2026-12-22T20:00:00Z"), "23 Dec 2026");

  // 2026-12-22T18:29:00Z is 2026-12-22 23:59 IST
  assert.equal(formatDateIST("2026-12-22T18:29:00Z"), "22 Dec 2026");

  // 2026-12-22T18:31:00Z is 2026-12-23 00:01 IST
  assert.equal(formatDateIST("2026-12-22T18:31:00Z"), "23 Dec 2026");
});

test("formatDateTimeIST renders consistent IST date and short time", () => {
  const formatted = formatDateTimeIST("2026-12-22T20:00:00Z");
  assert.match(formatted, /23 Dec 2026/);
  assert.match(formatted, /1:30\s?am/i);
});

test("formatDateIST preserves date-only YYYY-MM-DD values without day shift", () => {
  assert.equal(formatDateIST("2026-01-01"), "1 Jan 2026");
  assert.equal(formatDateIST("2026-12-23"), "23 Dec 2026");
  assert.equal(formatDateIST(null), "—");
  assert.equal(formatDateIST(undefined), "—");
  assert.equal(formatDateIST("not-a-date"), "—");
});

test("getTodayIsoDateIST matches Fix 1 IST calendar date calculation", () => {
  // 2026-12-22T18:29:00Z -> 2026-12-22 IST
  assert.equal(getTodayIsoDateIST(new Date("2026-12-22T18:29:00Z")), "2026-12-22");
  // 2026-12-22T18:31:00Z -> 2026-12-23 IST
  assert.equal(getTodayIsoDateIST(new Date("2026-12-22T18:31:00Z")), "2026-12-23");

  const recorderSrc = readFileSync(
    resolve("src/components/fees/payment-recorder.tsx"),
    "utf8"
  );
  assert.match(recorderSrc, /timeZone: "Asia\/Kolkata"/);
});

test("all 8 components use shared IST formatter without un-zoned toLocale calls", () => {
  const components = [
    "src/components/attendance/attendance-marker.tsx",
    "src/components/batches/batch-enrollment-manager.tsx",
    "src/components/batches/batch-student-code-card.tsx",
    "src/components/batches/batch-teacher-manager.tsx",
    "src/components/classes/class-student-manager.tsx",
    "src/components/student/profile-details.tsx",
    "src/components/students/student-enrollment-code-card.tsx",
    "src/components/students/student-profile-tabs.tsx",
  ];
  for (const file of components) {
    const src = readFileSync(resolve(file), "utf8");
    assert.match(src, /@\/lib\/date-format/, `${file} should import @/lib/date-format`);
    assert.doesNotMatch(src, /toLocaleDateString\(/, `${file} should not call raw toLocaleDateString`);
    assert.doesNotMatch(src, /toLocaleString\(/, `${file} should not call raw toLocaleString`);
  }
});

test("all 6 server pages use shared IST formatter without un-zoned toLocale calls", () => {
  const pages = [
    "src/app/(dashboard)/admin/attendance/page.tsx",
    "src/app/(dashboard)/admin/attendance/[id]/page.tsx",
    "src/app/(dashboard)/admin/dashboard/page.tsx",
    "src/app/student/(portal)/attendance/page.tsx",
    "src/app/student/(portal)/tests/page.tsx",
    "src/app/student/(portal)/tests/[id]/page.tsx",
  ];
  for (const file of pages) {
    const src = readFileSync(resolve(file), "utf8");
    assert.match(src, /@\/lib\/date-format/, `${file} should import @/lib/date-format`);
    assert.doesNotMatch(src, /toLocaleDateString\(/, `${file} should not call raw toLocaleDateString`);
    assert.doesNotMatch(src, /toLocaleString\(/, `${file} should not call raw toLocaleString`);
    assert.doesNotMatch(src, /toLocaleTimeString\(/, `${file} should not call raw toLocaleTimeString`);
  }
});
