import { readSheet } from "read-excel-file/universal";
import writeXlsxFile from "write-excel-file/universal";
import type { OptionKey, TestQuestionInput } from "@/lib/validations/tests";

export const EXCEL_QUESTION_COLUMNS = [
  "Question ID",
  "Question",
  "Option A",
  "Option B",
  "Option C",
  "Option D",
  "Correct Answer",
  "Marks",
  "Negative Marks",
  "Explanation",
  "Image Filename",
] as const;

export const MAX_EXCEL_FILE_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_EXCEL_QUESTIONS = 500;

export interface ParsedExcelQuestionRow {
  rowNumber: number;
  questionId: string | null;
  questionText: string;
  optionA: string;
  optionB: string;
  optionC: string;
  optionD: string;
  correctAnswer: OptionKey | null;
  marks: number;
  negativeMarks: number;
  explanation: string | null;
  imageFilename: string | null;
  isValid: boolean;
  errors: string[];
  warnings: string[];
}

export interface ExcelParseResult {
  totalFound: number;
  validCount: number;
  invalidCount: number;
  rows: ParsedExcelQuestionRow[];
  errors: string[];
  warnings: string[];
  validQuestions: (TestQuestionInput & { imageFilename: string | null; rowNumber: number })[];
}

function cellToString(val: unknown): string {
  if (val === null || val === undefined) return "";
  return String(val).trim();
}

export async function generateQuestionTemplateXlsx(): Promise<Blob> {
  const headerRow = EXCEL_QUESTION_COLUMNS.map((col) => ({
    value: col,
    fontWeight: "bold" as const,
  }));

  const sampleRow1 = [
    { value: "Q1" },
    { value: "What is the SI unit of force?" },
    { value: "Joule" },
    { value: "Newton" },
    { value: "Watt" },
    { value: "Pascal" },
    { value: "B" },
    { value: 4 },
    { value: 1 },
    { value: "Force = mass × acceleration; SI unit is Newton (N)." },
    { value: "q1.png" },
  ];

  const sampleRow2 = [
    { value: "Q2" },
    { value: "Which gas is evolved when zinc reacts with dilute H₂SO₄?" },
    { value: "Oxygen (O₂)" },
    { value: "Carbon dioxide (CO₂)" },
    { value: "Hydrogen (H₂)" },
    { value: "Nitrogen (N₂)" },
    { value: "C" },
    { value: 4 },
    { value: 1 },
    { value: "Zn + H₂SO₄ → ZnSO₄ + H₂↑" },
    { value: "" },
  ];

  return writeXlsxFile([headerRow, sampleRow1, sampleRow2]).toBlob();
}

export async function generateOfflineMarksTemplateXlsx(
  students: { studentCode: string; fullName: string }[]
): Promise<Blob> {
  const headerRow = [
    { value: "Student ID", fontWeight: "bold" as const },
    { value: "Student Name", fontWeight: "bold" as const },
    { value: "Obtained Marks", fontWeight: "bold" as const },
    { value: "Remarks", fontWeight: "bold" as const },
  ];

  const dataRows = students.map((s) => [
    { value: s.studentCode },
    { value: s.fullName },
    { value: "" },
    { value: "" },
  ]);

  return writeXlsxFile([headerRow, ...dataRows]).toBlob();
}

export async function parseQuestionExcelBuffer(
  buffer: ArrayBuffer | Uint8Array,
  options?: { negativeMarkingEnabled?: boolean; defaultNegativeMarks?: number }
): Promise<ExcelParseResult> {
  const sheet = await readSheet(buffer);

  if (!sheet || sheet.length < 2) {
    return {
      totalFound: 0,
      validCount: 0,
      invalidCount: 0,
      rows: [],
      errors: ["The Excel file is empty or has no question rows."],
      warnings: [],
      validQuestions: [],
    };
  }

  const header = sheet[0].map((c) => cellToString(c).toLowerCase());
  const colIndex = (name: string) => header.indexOf(name.toLowerCase());

  const idxId = colIndex("Question ID");
  const idxQ = colIndex("Question");
  const idxA = colIndex("Option A");
  const idxB = colIndex("Option B");
  const idxC = colIndex("Option C");
  const idxD = colIndex("Option D");
  const idxCorrect = colIndex("Correct Answer");
  const idxMarks = colIndex("Marks");
  const idxNeg = colIndex("Negative Marks");
  const idxExp = colIndex("Explanation");
  const idxImg = colIndex("Image Filename");

  const missingHeaders: string[] = [];
  for (const req of ["Question", "Option A", "Option B", "Option C", "Option D", "Correct Answer", "Marks"]) {
    if (colIndex(req) === -1) missingHeaders.push(req);
  }
  if (missingHeaders.length > 0) {
    return {
      totalFound: 0,
      validCount: 0,
      invalidCount: 0,
      rows: [],
      errors: [
        `Missing required Excel column(s): ${missingHeaders.join(", ")}. Download and use the official template.`,
      ],
      warnings: [],
      validQuestions: [],
    };
  }

  const rows: ParsedExcelQuestionRow[] = [];
  const allErrors: string[] = [];
  const allWarnings: string[] = [];
  const seenIds = new Map<string, number>();

  for (let i = 1; i < sheet.length; i++) {
    const raw = sheet[i];
    const rowNumber = i + 1;

    // Skip completely blank trailing rows
    const hasAnyValue = raw.some((cell) => cellToString(cell) !== "");
    if (!hasAnyValue) continue;

    if (rows.length >= MAX_EXCEL_QUESTIONS) {
      allErrors.push(
        `Row ${rowNumber}: Exceeded maximum of ${MAX_EXCEL_QUESTIONS} questions per import.`
      );
      break;
    }

    const questionId = idxId >= 0 ? cellToString(raw[idxId]) || null : null;
    const questionText = cellToString(raw[idxQ]);
    const optionA = cellToString(raw[idxA]);
    const optionB = cellToString(raw[idxB]);
    const optionC = cellToString(raw[idxC]);
    const optionD = cellToString(raw[idxD]);
    const rawCorrect = cellToString(raw[idxCorrect]).toUpperCase();
    const rawMarks = cellToString(raw[idxMarks]);
    const rawNeg = idxNeg >= 0 ? cellToString(raw[idxNeg]) : "";
    const explanation = idxExp >= 0 ? cellToString(raw[idxExp]) || null : null;
    const imageFilename = idxImg >= 0 ? cellToString(raw[idxImg]) || null : null;

    const rowErrors: string[] = [];
    const rowWarnings: string[] = [];

    if (!questionText) rowErrors.push(`Row ${rowNumber}: Question text is empty.`);
    if (!optionA) rowErrors.push(`Row ${rowNumber}: Option A is empty.`);
    if (!optionB) rowErrors.push(`Row ${rowNumber}: Option B is empty.`);
    if (!optionC) rowErrors.push(`Row ${rowNumber}: Option C is empty.`);
    if (!optionD) rowErrors.push(`Row ${rowNumber}: Option D is empty.`);

    let correctAnswer: OptionKey | null = null;
    if (!rawCorrect) {
      rowErrors.push(`Row ${rowNumber}: Correct answer is missing.`);
    } else if (["A", "B", "C", "D"].includes(rawCorrect)) {
      correctAnswer = rawCorrect as OptionKey;
    } else {
      rowErrors.push(
        `Row ${rowNumber}: Invalid correct answer "${rawCorrect}". Must be A, B, C, or D.`
      );
    }

    const parsedMarks = Number(rawMarks);
    if (!rawMarks || Number.isNaN(parsedMarks) || parsedMarks <= 0) {
      rowErrors.push(`Row ${rowNumber}: Invalid marks value.`);
    }

    let parsedNeg = 0;
    if (rawNeg !== "") {
      parsedNeg = Number(rawNeg);
      if (Number.isNaN(parsedNeg) || parsedNeg < 0) {
        rowErrors.push(`Row ${rowNumber}: Invalid negative marks value.`);
      } else if (!options?.negativeMarkingEnabled && parsedNeg > 0) {
        rowWarnings.push(
          `Row ${rowNumber}: Negative marks (${parsedNeg}) provided while negative marking is disabled in test settings.`
        );
      }
    } else if (options?.negativeMarkingEnabled && options.defaultNegativeMarks) {
      parsedNeg = options.defaultNegativeMarks;
    }

    if (questionId) {
      const normalizedId = questionId.toLowerCase();
      if (seenIds.has(normalizedId)) {
        rowErrors.push(
          `Row ${rowNumber}: Duplicate Question ID "${questionId}" (first seen at Row ${seenIds.get(normalizedId)}).`
        );
      } else {
        seenIds.set(normalizedId, rowNumber);
      }
    }

    const isValid = rowErrors.length === 0;
    allErrors.push(...rowErrors);
    allWarnings.push(...rowWarnings);

    rows.push({
      rowNumber,
      questionId,
      questionText,
      optionA,
      optionB,
      optionC,
      optionD,
      correctAnswer,
      marks: Number.isNaN(parsedMarks) ? 0 : parsedMarks,
      negativeMarks: Number.isNaN(parsedNeg) ? 0 : parsedNeg,
      explanation,
      imageFilename,
      isValid,
      errors: rowErrors,
      warnings: rowWarnings,
    });
  }

  const validRows = rows.filter((r) => r.isValid);
  const validQuestions = validRows.map((r) => ({
    rowNumber: r.rowNumber,
    external_question_id: r.questionId,
    question_text: r.questionText,
    options: [
      { key: "A" as const, text: r.optionA },
      { key: "B" as const, text: r.optionB },
      { key: "C" as const, text: r.optionC },
      { key: "D" as const, text: r.optionD },
    ],
    correct_answer: r.correctAnswer!,
    marks: r.marks,
    negative_marks: r.negativeMarks,
    explanation: r.explanation,
    imageFilename: r.imageFilename,
  }));

  return {
    totalFound: rows.length,
    validCount: validRows.length,
    invalidCount: rows.length - validRows.length,
    rows,
    errors: allErrors,
    warnings: allWarnings,
    validQuestions,
  };
}

export async function parseOfflineMarksExcelBuffer(
  buffer: ArrayBuffer | Uint8Array,
  maxMarks: number
): Promise<{
  entries: { studentCode: string; obtainedMarks: number; remarks: string }[];
  errors: string[];
}> {
  const sheet = await readSheet(buffer);
  if (!sheet || sheet.length < 2) {
    return { entries: [], errors: ["The Excel file has no student mark rows."] };
  }

  const header = sheet[0].map((c) => cellToString(c).toLowerCase());
  const idxCode = header.indexOf("student id");
  const idxMarks = header.indexOf("obtained marks");
  const idxRemarks = header.indexOf("remarks");

  if (idxCode === -1 || idxMarks === -1) {
    return {
      entries: [],
      errors: [
        'Missing required columns "Student ID" and "Obtained Marks". Download the offline marks template first.',
      ],
    };
  }

  const entries: { studentCode: string; obtainedMarks: number; remarks: string }[] = [];
  const errors: string[] = [];
  const seen = new Set<string>();

  for (let i = 1; i < sheet.length; i++) {
    const raw = sheet[i];
    const rowNum = i + 1;
    if (!raw.some((c) => cellToString(c) !== "")) continue;

    const studentCode = cellToString(raw[idxCode]);
    const rawMarks = cellToString(raw[idxMarks]);
    const remarks = idxRemarks >= 0 ? cellToString(raw[idxRemarks]) : "";

    if (!studentCode) {
      errors.push(`Row ${rowNum}: Student ID is missing.`);
      continue;
    }
    if (seen.has(studentCode.toLowerCase())) {
      errors.push(`Row ${rowNum}: Duplicate Student ID "${studentCode}".`);
      continue;
    }
    seen.add(studentCode.toLowerCase());

    const marks = Number(rawMarks);
    if (rawMarks === "" || Number.isNaN(marks) || marks < 0 || marks > maxMarks) {
      errors.push(
        `Row ${rowNum}: Invalid Obtained Marks "${rawMarks}" (must be between 0 and ${maxMarks}).`
      );
      continue;
    }

    entries.push({ studentCode, obtainedMarks: marks, remarks });
  }

  return { entries, errors };
}
