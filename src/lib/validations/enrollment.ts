import { z } from "zod";

export const redeemEnrollmentCodeSchema = z.object({
  code: z
    .string()
    .trim()
    .min(6, "Enter a valid enrollment code (e.g. GD-XXXX-XXXX)")
    .max(32, "Enrollment code is too long")
    .regex(/^[A-Za-z0-9-]+$/, "Code can only contain letters, numbers, and hyphens"),
});

export const studentOnboardingDetailsSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, "Full name must be at least 2 characters")
    .max(120, "Full name must be under 120 characters"),
  classGrade: z
    .string()
    .trim()
    .min(1, "Class / Grade is required")
    .max(40, "Class / Grade must be under 40 characters"),
  phone: z
    .string()
    .trim()
    .regex(/^[0-9+\-\s()]{7,20}$/, "Enter a valid phone number"),
});

export const studentBatchEnrollmentSchema = studentOnboardingDetailsSchema.merge(
  redeemEnrollmentCodeSchema
);

export type RedeemEnrollmentCodeInput = z.infer<typeof redeemEnrollmentCodeSchema>;
export type StudentOnboardingDetailsInput = z.infer<
  typeof studentOnboardingDetailsSchema
>;
export type StudentBatchEnrollmentInput = z.infer<
  typeof studentBatchEnrollmentSchema
>;
