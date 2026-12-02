import { z } from "zod";

export const CLASS_PRESETS = [
  "Class 1",
  "Class 2",
  "Class 3",
  "Class 4",
  "Class 5",
  "Class 6",
  "Class 7",
  "Class 8",
  "Class 9",
  "Class 10",
  "Class 11",
  "Class 12",
] as const;

export const classFormSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Class name is required")
    .max(60, "Class name must be under 60 characters"),
  section: z
    .string()
    .trim()
    .max(20, "Section must be under 20 characters")
    .optional()
    .or(z.literal("")),
  academicYear: z
    .string()
    .trim()
    .min(4, "Academic year is required (e.g. 2026-2027)")
    .max(20, "Academic year must be under 20 characters"),
  status: z.enum(["active", "archived"]),
});

export type ClassFormInput = z.infer<typeof classFormSchema>;
