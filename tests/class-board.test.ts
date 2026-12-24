import test from "node:test";
import assert from "node:assert/strict";
import {
  CLASS_PRESETS,
  EDUCATION_BOARD_OPTIONS,
  classFormSchema,
  formatEducationBoard,
  formatClassLabel,
} from "../src/lib/validations/class";

test("classFormSchema accepts CBSE and STATE boards and rejects missing/invalid boards", () => {
  assert.equal(CLASS_PRESETS.length, 12);
  assert.deepEqual(EDUCATION_BOARD_OPTIONS, [
    { value: "CBSE", label: "CBSE Board" },
    { value: "STATE", label: "State Board" },
  ]);

  const cbseValid = classFormSchema.safeParse({
    name: "Class 10",
    board: "CBSE",
    academicYear: "2026-2027",
    status: "active",
  });
  assert.equal(cbseValid.success, true);

  const stateValid = classFormSchema.safeParse({
    name: "Class 12",
    board: "STATE",
    academicYear: "2026-2027",
    status: "active",
  });
  assert.equal(stateValid.success, true);

  const missingBoard = classFormSchema.safeParse({
    name: "Class 8",
    academicYear: "2026-2027",
    status: "active",
  });
  assert.equal(missingBoard.success, false);

  const invalidBoard = classFormSchema.safeParse({
    name: "Class 8",
    board: "ICSE",
    academicYear: "2026-2027",
    status: "active",
  });
  assert.equal(invalidBoard.success, false);
});

test("formatEducationBoard and formatClassLabel format CBSE, State, and legacy classes accurately", () => {
  assert.equal(formatEducationBoard("CBSE"), "CBSE Board");
  assert.equal(formatEducationBoard("STATE"), "State Board");
  assert.equal(formatEducationBoard(null), null);
  assert.equal(formatEducationBoard(null, "A"), "Section A");

  assert.equal(
    formatClassLabel({ name: "Class 10", board: "CBSE" }),
    "Class 10 (CBSE Board)"
  );
  assert.equal(
    formatClassLabel({ name: "Class 10", board: "STATE" }),
    "Class 10 (State Board)"
  );
  assert.equal(
    formatClassLabel({ name: "Class 9", board: null, section: null }),
    "Class 9"
  );
  assert.equal(
    formatClassLabel({ name: "Class 9", board: null, section: "B" }),
    "Class 9 (Section B)"
  );
});
