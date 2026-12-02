import { z } from "zod";

export type AttendanceStatusValue = "present" | "absent";

export const attendanceRecordInputSchema = z.object({
  studentId: z.string().uuid("Invalid student ID"),
  status: z.enum(["present", "absent"]),
  remarks: z
    .string()
    .trim()
    .max(200, "Remarks must be under 200 characters")
    .optional()
    .or(z.literal("")),
});

export const submitAttendanceSchema = z.object({
  batchId: z.string().uuid("Invalid batch ID"),
  attendanceDate: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Select a valid attendance date"),
  records: z
    .array(attendanceRecordInputSchema)
    .min(1, "At least one student record is required"),
});

export const correctAttendanceSchema = z.object({
  sessionId: z.string().uuid("Invalid session ID"),
  studentId: z.string().uuid("Invalid student ID"),
  status: z.enum(["present", "absent"]),
  remarks: z
    .string()
    .trim()
    .max(200, "Remarks must be under 200 characters")
    .optional()
    .or(z.literal("")),
});

export type SubmitAttendanceInput = z.infer<typeof submitAttendanceSchema>;
export type CorrectAttendanceInput = z.infer<typeof correctAttendanceSchema>;
