import { z } from "zod";

export const DAYS_OF_WEEK = [
  { value: "mon", label: "Mon" },
  { value: "tue", label: "Tue" },
  { value: "wed", label: "Wed" },
  { value: "thu", label: "Thu" },
  { value: "fri", label: "Fri" },
  { value: "sat", label: "Sat" },
  { value: "sun", label: "Sun" },
] as const;

export const DAY_LABELS: Record<string, string> = {
  mon: "Mon",
  tue: "Tue",
  wed: "Wed",
  thu: "Thu",
  fri: "Fri",
  sat: "Sat",
  sun: "Sun",
};

export const BATCH_SUBJECTS = [
  "Maths",
  "Science",
  "History",
  "Geography",
  "Social Science",
  "Marathi",
  "Hindi",
  "English",
] as const;
export type BatchSubject = (typeof BATCH_SUBJECTS)[number];

export const BATCH_SUBJECT_OPTIONS = BATCH_SUBJECTS.map((subject) => ({
  value: subject,
  label: subject,
}));

const timeRegex = /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/;

export const batchFormSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, "Batch name must be at least 2 characters")
      .max(100, "Batch name must be under 100 characters"),
    classGrade: z
      .string()
      .trim()
      .min(1, "Class/grade is required")
      .max(40, "Class/grade must be under 40 characters"),
    classId: z
      .string()
      .trim()
      .uuid("Invalid academic class")
      .optional()
      .or(z.literal("")),
    subjectName: z.enum(BATCH_SUBJECTS, {
      message: "Select Subject",
    }),
    daysOfWeek: z
      .array(z.enum(["mon", "tue", "wed", "thu", "fri", "sat", "sun"]))
      .min(1, "Select at least one day of the week"),
    startTime: z.string().trim().regex(timeRegex, "Enter a valid start time"),
    endTime: z.string().trim().regex(timeRegex, "Enter a valid end time"),
    room: z
      .string()
      .trim()
      .max(60, "Room must be under 60 characters")
      .optional()
      .or(z.literal("")),
    capacity: z
      .string()
      .trim()
      .optional()
      .or(z.literal(""))
      .refine(
        (val) => !val || (/^\d+$/.test(val) && Number(val) > 0 && Number(val) <= 500),
        "Capacity must be a positive whole number (max 500)"
      ),
    status: z.enum(["active", "inactive"]),
  })
  .refine(
    (data) => {
      const start = data.startTime.slice(0, 5);
      const end = data.endTime.slice(0, 5);
      return end > start;
    },
    {
      message: "End time must be after start time",
      path: ["endTime"],
    }
  );

export type BatchFormInput = z.infer<typeof batchFormSchema>;

export function formatTime12h(timeStr: string): string {
  const [hStr, mStr] = timeStr.split(":");
  const h = Number(hStr);
  const m = mStr ?? "00";
  if (Number.isNaN(h)) return timeStr;
  const period = h >= 12 ? "PM" : "AM";
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${hour12}:${m} ${period}`;
}
