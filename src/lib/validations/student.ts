import { z } from "zod";

const phoneRegex = /^[0-9+\-\s()]{7,20}$/;

export const studentFormSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, "Full name must be at least 2 characters")
    .max(120, "Full name must be under 120 characters"),
  classGrade: z
    .string()
    .trim()
    .min(1, "Class/grade is required")
    .max(40, "Class/grade must be under 40 characters"),
  school: z
    .string()
    .trim()
    .max(120, "School name must be under 120 characters")
    .optional()
    .or(z.literal("")),
  studentPhone: z
    .string()
    .trim()
    .regex(phoneRegex, "Enter a valid student phone number")
    .optional()
    .or(z.literal("")),
  parentName: z
    .string()
    .trim()
    .min(2, "Parent/guardian name must be at least 2 characters")
    .max(120, "Parent/guardian name must be under 120 characters"),
  parentPhone: z
    .string()
    .trim()
    .regex(phoneRegex, "Enter a valid parent phone number"),
  parentEmail: z
    .string()
    .trim()
    .email("Enter a valid parent email address")
    .optional()
    .or(z.literal("")),
  address: z
    .string()
    .trim()
    .max(300, "Address must be under 300 characters")
    .optional()
    .or(z.literal("")),
  admissionDate: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Select a valid admission date"),
  photoUrl: z
    .string()
    .trim()
    .url("Enter a valid photo URL (https://...)")
    .refine(
      (val) => /^https?:\/\//i.test(val),
      "Photo URL must start with http:// or https://"
    )
    .optional()
    .or(z.literal("")),
  notes: z
    .string()
    .trim()
    .max(500, "Notes must be under 500 characters")
    .optional()
    .or(z.literal("")),
  status: z.enum(["active", "inactive", "archived"]),
});

export type StudentFormInput = z.infer<typeof studentFormSchema>;

export const permanentDeleteStudentSchema = z.object({
  studentId: z.string().uuid("Invalid student ID"),
  confirmStudentCode: z
    .string()
    .trim()
    .min(1, "Enter the Student ID to confirm permanent deletion"),
});

export type PermanentDeleteStudentInput = z.infer<
  typeof permanentDeleteStudentSchema
>;
