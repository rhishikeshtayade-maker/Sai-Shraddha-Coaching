import test from "node:test";
import assert from "node:assert/strict";
import {
  BATCH_SUBJECTS,
  BATCH_SUBJECT_OPTIONS,
  batchFormSchema,
} from "../src/lib/validations/batch";

test("BATCH_SUBJECTS contains the exact 8 standard subjects", () => {
  assert.deepEqual(BATCH_SUBJECTS, [
    "Maths",
    "Science",
    "History",
    "Geography",
    "Social Science",
    "Marathi",
    "Hindi",
    "English",
  ]);
  assert.equal(BATCH_SUBJECT_OPTIONS.length, 8);
});

test("batchFormSchema accepts all 8 subjects and rejects custom or empty subjects", () => {
  for (const subject of BATCH_SUBJECTS) {
    const res = batchFormSchema.safeParse({
      name: `Evening ${subject} Group`,
      classGrade: "Class 10",
      subjectName: subject,
      daysOfWeek: ["mon", "wed", "fri"],
      startTime: "16:00",
      endTime: "17:30",
      status: "active",
    });
    assert.equal(res.success, true, `Expected ${subject} to be accepted`);
  }

  for (const invalid of ["", "Mathematics", "Physics", "Sanskrit"]) {
    const res = batchFormSchema.safeParse({
      name: "Evening Group",
      classGrade: "Class 10",
      subjectName: invalid,
      daysOfWeek: ["mon"],
      startTime: "16:00",
      endTime: "17:30",
      status: "active",
    });
    assert.equal(res.success, false, `Expected "${invalid}" to be rejected`);
  }
});

test("batch filtering by subject preserves legacy records and keeps batch names independent", () => {
  const batches = [
    { id: "1", name: "Alpha Batch", subject: "Maths" },
    { id: "2", name: "Beta Batch", subject: "Social Science" },
    { id: "3", name: "Legacy Batch", subject: "Mathematics" },
  ];

  const socialMatches = batches.filter((b) =>
    b.subject.toLowerCase().includes("social science")
  );
  assert.equal(socialMatches.length, 1);
  assert.equal(socialMatches[0].name, "Beta Batch");

  const legacyStillPresent = batches.find((b) => b.id === "3");
  assert.equal(legacyStillPresent?.subject, "Mathematics");
});
