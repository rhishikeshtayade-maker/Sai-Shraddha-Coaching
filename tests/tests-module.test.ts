import { describe, it } from "node:test";
import assert from "node:assert/strict";
import JSZip from "jszip";
import writeXlsxFile from "write-excel-file/universal";
import {
  generateOfflineMarksTemplateXlsx,
  generateQuestionTemplateXlsx,
  parseOfflineMarksExcelBuffer,
  parseQuestionExcelBuffer,
} from "../src/lib/tests/excel-questions";
import { validateQuestionImageBytes } from "../src/lib/tests/image-security";
import {
  extractValidatedImagesFromZip,
  isUnsafeZipPath,
  reconcileExcelAndZipImages,
} from "../src/lib/tests/zip-images";
import { gradeMcqAttempt } from "../src/lib/tests/grading";
import {
  createTestSchema,
  scheduleTestSchema,
} from "../src/lib/validations/tests";

const VALID_PNG_BYTES = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
  0x49, 0x48, 0x44, 0x52,
]);
const VALID_JPG_BYTES = new Uint8Array([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
]);

async function toArrayBuffer(out: unknown): Promise<ArrayBuffer> {
  if (out instanceof Blob) {
    return out.arrayBuffer();
  }
  if (out instanceof Uint8Array) {
    return out.buffer.slice(out.byteOffset, out.byteOffset + out.byteLength) as ArrayBuffer;
  }
  const chunks: Uint8Array[] = [];
  for await (const chunk of out as AsyncIterable<Uint8Array>) {
    chunks.push(chunk instanceof Uint8Array ? chunk : new Uint8Array(chunk));
  }
  const total = chunks.reduce((sum, c) => sum + c.byteLength, 0);
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    merged.set(c, offset);
    offset += c.byteLength;
  }
  return merged.buffer;
}

describe("Phase 4 Tests & Results Module", () => {
  it("generates and parses the official Excel MCQ template", async () => {
    const template = await generateQuestionTemplateXlsx();
    const buf = await toArrayBuffer(template);
    const parsed = await parseQuestionExcelBuffer(buf, {
      negativeMarkingEnabled: true,
      defaultNegativeMarks: 1,
    });

    assert.equal(parsed.totalFound, 2);
    assert.equal(parsed.validCount, 2);
    assert.equal(parsed.invalidCount, 0);
    assert.equal(parsed.validQuestions[0].correct_answer, "B");
    assert.equal(parsed.validQuestions[0].imageFilename, "q1.png");
    assert.equal(parsed.validQuestions[1].external_question_id, "Q2");
  });

  it("reports exact row-level Excel validation errors and duplicate IDs", async () => {
    const rows = [
      [
        { value: "Question ID" },
        { value: "Question" },
        { value: "Option A" },
        { value: "Option B" },
        { value: "Option C" },
        { value: "Option D" },
        { value: "Correct Answer" },
        { value: "Marks" },
      ],
      [
        { value: "Q1" },
        { value: "Valid Q" },
        { value: "A1" },
        { value: "B1" },
        { value: "C1" },
        { value: "D1" },
        { value: "A" },
        { value: 4 },
      ],
      [
        { value: "Q1" },
        { value: "Duplicate ID & missing option C" },
        { value: "A2" },
        { value: "B2" },
        { value: "" },
        { value: "D2" },
        { value: "" },
        { value: -2 },
      ],
    ];
    const xlsxOut = await writeXlsxFile(rows).toBlob();
    const parsed = await parseQuestionExcelBuffer(await toArrayBuffer(xlsxOut));

    assert.equal(parsed.totalFound, 2);
    assert.equal(parsed.validCount, 1);
    assert.equal(parsed.invalidCount, 1);
    assert.ok(parsed.errors.some((e) => e.includes("Row 3: Option C is empty.")));
    assert.ok(parsed.errors.some((e) => e.includes("Row 3: Correct answer is missing.")));
    assert.ok(parsed.errors.some((e) => e.includes("Row 3: Invalid marks value.")));
    assert.ok(parsed.errors.some((e) => e.includes('Row 3: Duplicate Question ID "Q1"')));
  });

  it("validates image magic bytes and rejects spoofed extensions", () => {
    const okPng = validateQuestionImageBytes({
      filename: "diagram.png",
      declaredMime: "image/png",
      bytes: VALID_PNG_BYTES,
    });
    assert.equal(okPng.valid, true);
    assert.equal(okPng.detectedMime, "image/png");

    const spoofed = validateQuestionImageBytes({
      filename: "fake.jpg",
      declaredMime: "image/jpeg",
      bytes: new TextEncoder().encode("not an image at all!!"),
    });
    assert.equal(spoofed.valid, false);
  });

  it("blocks ZIP path traversal and reconciles missing/unused images", async () => {
    assert.equal(isUnsafeZipPath("../evil.png"), true);
    assert.equal(isUnsafeZipPath("/etc/passwd"), true);
    assert.equal(isUnsafeZipPath("C:\\evil.png"), true);
    assert.equal(isUnsafeZipPath("images/q1.jpg"), false);

    const zip = new JSZip();
    zip.file("q1.jpg", VALID_JPG_BYTES);
    zip.file("unused.png", VALID_PNG_BYTES);
    zip.file("not_an_image.txt", new TextEncoder().encode("hello"));
    const buf = await zip.generateAsync({ type: "uint8array" });

    const extracted = await extractValidatedImagesFromZip(buf);
    assert.ok(extracted.errors.some((e) => e.includes("not_an_image.txt")));
    assert.equal(extracted.imagesByName.has("q1.jpg"), true);

    const recon = reconcileExcelAndZipImages(
      [
        { rowNumber: 2, filename: "q1.jpg" },
        { rowNumber: 3, filename: "missing.png" },
      ],
      extracted.imagesByName
    );
    assert.equal(recon.matchedCount, 1);
    assert.deepEqual(recon.missingReferences, [
      'Row 3: Referenced image "missing.png" is missing.',
    ]);
    assert.deepEqual(recon.unusedImages, ["unused.png"]);
  });

  it("grades MCQ attempts with negative marking and pass/fail threshold", () => {
    const summary = gradeMcqAttempt({
      questions: [
        { id: "q1", correct_answer: "A", marks: 4, negative_marks: 1 },
        { id: "q2", correct_answer: "B", marks: 4, negative_marks: 1 },
        { id: "q3", correct_answer: "C", marks: 4, negative_marks: 1 },
      ],
      answers: [
        { question_id: "q1", selected_answer: "A" }, // +4
        { question_id: "q2", selected_answer: "D" }, // -1
        { question_id: "q3", selected_answer: null }, // 0
      ],
      passingMarks: 3,
      negativeMarkingEnabled: true,
      defaultNegativeMarks: 1,
    });

    assert.equal(summary.obtainedMarks, 3);
    assert.equal(summary.totalMarks, 12);
    assert.equal(summary.percentage, 25);
    assert.equal(summary.resultStatus, "pass");
    assert.equal(summary.correctCount, 1);
    assert.equal(summary.wrongCount, 1);
    assert.equal(summary.unansweredCount, 1);
  });

  it("generates and parses offline marks Excel sheet", async () => {
    const out = await generateOfflineMarksTemplateXlsx([
      { studentCode: "STU-001", fullName: "Aarav Sharma" },
    ]);
    const templateParsed = await parseOfflineMarksExcelBuffer(await toArrayBuffer(out), 100);
    assert.equal(templateParsed.errors.length, 1);

    const filled = await writeXlsxFile([
      [
        { value: "Student ID" },
        { value: "Student Name" },
        { value: "Obtained Marks" },
        { value: "Remarks" },
      ],
      [
        { value: "STU-001" },
        { value: "Aarav Sharma" },
        { value: 88 },
        { value: "Good" },
      ],
    ]).toBlob();
    const parsed = await parseOfflineMarksExcelBuffer(await toArrayBuffer(filled), 100);
    assert.equal(parsed.errors.length, 0);
    assert.equal(parsed.entries.length, 1);
    assert.equal(parsed.entries[0].obtainedMarks, 88);
  });

  it("rejects schedules where end time is not after start time", () => {
    const res = scheduleTestSchema.safeParse({
      testId: "11111111-1111-4111-8111-111111111111",
      action: "schedule",
      startsAt: "2026-12-10T10:00",
      endsAt: "2026-12-10T09:00",
      resultPublishMode: "manual",
    });
    assert.equal(res.success, false);

    const testRes = createTestSchema.safeParse({
      title: "Science Unit Test",
      classId: "11111111-1111-4111-8111-111111111111",
      batchId: "22222222-2222-4222-8222-222222222222",
      subject: "Science",
      startsAt: "2026-12-10T10:00",
      endsAt: "2026-12-10T09:30",
    });
    assert.equal(testRes.success, false);
  });
});
