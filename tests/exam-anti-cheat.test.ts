import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

test("StudentExamRunner includes debounced anti-cheat focus, tab-switch, and fullscreen listeners scoped to active exams", () => {
  const src = fs.readFileSync(
    path.resolve("src/components/tests/student-exam-runner.tsx"),
    "utf8"
  );

  assert.match(src, /MAX_VIOLATION_STRIKES = 3/);
  assert.match(src, /VIOLATION_DEBOUNCE_MS = 1500/);
  assert.match(src, /if \(!isExamActive \|\| !activeAttempt\) return;/);
  assert.match(src, /addEventListener\("visibilitychange"/);
  assert.match(src, /addEventListener\("blur"/);
  assert.match(src, /addEventListener\("fullscreenchange"/);
  assert.match(src, /nextCount >= MAX_VIOLATION_STRIKES/);
  assert.match(src, /handleAutoSubmit\(\)/);
  assert.match(src, /role="alertdialog"/);
  assert.match(src, /Return to Exam/);
});

test("StudentExamRunner locks selection, clipboard, contextmenu, shortcuts, and renders subtle non-blocking watermark", () => {
  const src = fs.readFileSync(
    path.resolve("src/components/tests/student-exam-runner.tsx"),
    "utf8"
  );

  assert.match(src, /select-none/);
  assert.match(src, /addEventListener\("copy"/);
  assert.match(src, /addEventListener\("cut"/);
  assert.match(src, /addEventListener\("paste"/);
  assert.match(src, /addEventListener\("contextmenu"/);
  assert.match(src, /e\.key === "F12"/);
  assert.match(src, /pointer-events-none select-none/);
  assert.match(src, /TODO: Persist violation_count to test_attempts/);

  const pageSrc = fs.readFileSync(
    path.resolve("src/app/student/(portal)/tests/[id]/page.tsx"),
    "utf8"
  );
  assert.match(pageSrc, /studentLabel=/);
});
