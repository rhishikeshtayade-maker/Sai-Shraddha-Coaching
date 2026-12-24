import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { permanentDeleteStudentSchema } from "../src/lib/validations/student";

describe("Permanent Student Deletion Validation", () => {
  it("requires a valid student UUID and non-empty confirmation Student ID", () => {
    const emptyCode = permanentDeleteStudentSchema.safeParse({
      studentId: "11111111-1111-4111-8111-111111111111",
      confirmStudentCode: "   ",
    });
    assert.equal(emptyCode.success, false);

    const badUuid = permanentDeleteStudentSchema.safeParse({
      studentId: "not-a-uuid",
      confirmStudentCode: "STU-2026-001",
    });
    assert.equal(badUuid.success, false);

    const valid = permanentDeleteStudentSchema.safeParse({
      studentId: "11111111-1111-4111-8111-111111111111",
      confirmStudentCode: "STU-2026-001",
    });
    assert.equal(valid.success, true);
  });
});
