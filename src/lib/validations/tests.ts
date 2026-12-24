import { z } from "zod";

export const TEST_TYPES = ["online_mcq", "offline_exam"] as const;
export type TestType = (typeof TEST_TYPES)[number];

export const TEST_STATUSES = ["draft", "scheduled", "published", "completed"] as const;
export type TestStatus = (typeof TEST_STATUSES)[number];

export const RESULT_PUBLISH_MODES = ["manual", "immediate_after_submit"] as const;
export type ResultPublishMode = (typeof RESULT_PUBLISH_MODES)[number];

export const OPTION_KEYS = ["A", "B", "C", "D"] as const;
export type OptionKey = (typeof OPTION_KEYS)[number];

export interface McqOption {
  key: OptionKey;
  text: string;
}

export interface QuestionImageMetadata {
  originalName?: string;
  mimeType?: string;
  sizeBytes?: number;
}

export interface TestQuestionInput {
  id?: string;
  external_question_id?: string | null;
  question_text: string;
  options: McqOption[];
  correct_answer: OptionKey;
  marks: number;
  negative_marks: number;
  explanation?: string | null;
  image_path?: string | null;
  image_metadata?: QuestionImageMetadata | null;
}

export const mcqOptionSchema = z.object({
  key: z.enum(OPTION_KEYS),
  text: z.string().trim().min(1, "Option text cannot be empty").max(1000),
});

export const testQuestionSchema = z.object({
  id: z.string().uuid().optional(),
  external_question_id: z.string().trim().max(64).nullable().optional(),
  question_text: z.string().trim().min(1, "Question text is required").max(5000),
  options: z.array(mcqOptionSchema).length(4, "Exactly 4 options (A–D) are required"),
  correct_answer: z.enum(OPTION_KEYS),
  marks: z.coerce.number().positive("Marks must be greater than 0").max(1000),
  negative_marks: z.coerce.number().min(0, "Negative marks cannot be negative").max(1000).default(0),
  explanation: z.string().trim().max(3000).nullable().optional(),
  image_path: z.string().trim().max(500).nullable().optional(),
  image_metadata: z
    .object({
      originalName: z.string().max(255).optional(),
      mimeType: z.string().max(100).optional(),
      sizeBytes: z.number().nonnegative().optional(),
    })
    .nullable()
    .optional(),
});

export const createTestSchema = z
  .object({
    title: z.string().trim().min(2, "Test title is required").max(160),
    classId: z.string().uuid("Select an academic class"),
    batchId: z.string().uuid("Select a batch"),
    subject: z.string().trim().min(1, "Subject is required").max(100),
    chapter: z.string().trim().max(160).optional().or(z.literal("")),
    description: z.string().trim().max(2000).optional().or(z.literal("")),
    instructions: z.string().trim().max(3000).optional().or(z.literal("")),
    testType: z.enum(TEST_TYPES).default("online_mcq"),
    durationMinutes: z.coerce.number().int().min(1).max(600).default(30),
    passingMarks: z.coerce.number().min(0).max(10000).default(0),
    negativeMarkingEnabled: z.boolean().default(false),
    negativeMarks: z.coerce.number().min(0).max(1000).default(0),
    maxAttempts: z.coerce.number().int().min(1).max(10).default(1),
    startsAt: z.string().optional().or(z.literal("")),
    endsAt: z.string().optional().or(z.literal("")),
    examDate: z.string().optional().or(z.literal("")),
    totalMarks: z.coerce.number().min(0).max(10000).default(0),
    resultPublishMode: z.enum(RESULT_PUBLISH_MODES).default("manual"),
  })
  .refine(
    (data) => {
      if (data.startsAt && data.endsAt) {
        return new Date(data.endsAt).getTime() > new Date(data.startsAt).getTime();
      }
      return true;
    },
    { message: "End date & time must be after start date & time", path: ["endsAt"] }
  );

export const scheduleTestSchema = z
  .object({
    testId: z.string().uuid(),
    action: z.enum(["draft", "schedule", "publish", "complete"]),
    startsAt: z.string().optional().or(z.literal("")),
    endsAt: z.string().optional().or(z.literal("")),
    resultPublishMode: z.enum(RESULT_PUBLISH_MODES).default("manual"),
  })
  .refine(
    (data) => {
      if (data.startsAt && data.endsAt) {
        return new Date(data.endsAt).getTime() > new Date(data.startsAt).getTime();
      }
      return true;
    },
    { message: "End date & time must be after start date & time", path: ["endsAt"] }
  );

export const offlineMarksEntrySchema = z.object({
  testId: z.string().uuid(),
  publishNow: z.boolean().default(false),
  entries: z
    .array(
      z.object({
        studentId: z.string().uuid(),
        obtainedMarks: z.coerce.number().min(0, "Marks cannot be negative"),
        remarks: z.string().trim().max(300).optional().or(z.literal("")),
      })
    )
    .min(1, "Enter marks for at least one student"),
});

export type CreateTestInput = z.infer<typeof createTestSchema>;
export type ScheduleTestInput = z.infer<typeof scheduleTestSchema>;
export type OfflineMarksEntryInput = z.infer<typeof offlineMarksEntrySchema>;
