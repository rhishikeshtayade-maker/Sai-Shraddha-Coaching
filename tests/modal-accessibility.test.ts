import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

test("useModalAccessibility hook handles Escape, initial focus, focus return, and Tab focus trap", () => {
  const hookSrc = readFileSync(
    resolve("src/lib/hooks/use-modal-accessibility.ts"),
    "utf8"
  );
  assert.match(hookSrc, /document\.activeElement/);
  assert.match(hookSrc, /previouslyFocused\.focus\(\)/);
  assert.match(hookSrc, /e\.key === "Escape"/);
  assert.match(hookSrc, /if \(!disabledRef\.current\)/);
  assert.match(hookSrc, /e\.key !== "Tab"/);
  assert.match(hookSrc, /e\.shiftKey/);
  assert.match(hookSrc, /last\.focus\(\)/);
  assert.match(hookSrc, /first\.focus\(\)/);
});

test("all 5 dialog components use useModalAccessibility, React.useId(), alertdialog/modal semantics, and preserve confirmation", () => {
  const files = [
    { path: "src/components/ui/confirm-dialog.tsx", checkConfirm: null },
    { path: "src/components/batches/delete-batch-button.tsx", checkConfirm: /canConfirm/ },
    { path: "src/components/classes/delete-class-button.tsx", checkConfirm: /canConfirm/ },
    { path: "src/components/students/delete-student-button.tsx", checkConfirm: /isMatched/ },
    { path: "src/components/fees/reset-payments-danger-zone.tsx", checkConfirm: /canConfirm/ },
  ];

  for (const item of files) {
    const src = readFileSync(resolve(item.path), "utf8");
    assert.match(src, /useModalAccessibility\(/, `${item.path} must use useModalAccessibility`);
    assert.match(src, /React\.useId\(\)/, `${item.path} must use React.useId()`);
    assert.match(src, /aria-modal="true"/, `${item.path} must set aria-modal="true"`);
    assert.match(src, /alertdialog/, `${item.path} must use role="alertdialog"`);
    assert.match(src, /aria-labelledby=\{titleId\}/, `${item.path} must bind aria-labelledby={titleId}`);
    assert.doesNotMatch(src, /id="confirm-dialog-title"/, `${item.path} must not hardcode dialog title ID`);
    assert.doesNotMatch(src, /id="reset-payments-modal-title"/, `${item.path} must not hardcode reset modal title ID`);
    if (item.checkConfirm) {
      assert.match(src, item.checkConfirm, `${item.path} must preserve confirmation guard`);
    }
  }
});
