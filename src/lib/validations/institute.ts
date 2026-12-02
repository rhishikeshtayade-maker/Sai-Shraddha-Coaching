import { z } from "zod";

export const instituteOnboardingSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Institute name must be at least 2 characters")
    .max(120, "Institute name must be under 120 characters"),
  phone: z
    .string()
    .trim()
    .regex(/^[0-9+\-\s()]{7,20}$/, "Enter a valid contact phone number")
    .optional()
    .or(z.literal("")),
  email: z
    .string()
    .trim()
    .email("Enter a valid institute email")
    .optional()
    .or(z.literal("")),
  city: z
    .string()
    .trim()
    .max(80, "City must be under 80 characters")
    .optional()
    .or(z.literal("")),
  address: z
    .string()
    .trim()
    .max(250, "Address must be under 250 characters")
    .optional()
    .or(z.literal("")),
  academicYear: z
    .string()
    .trim()
    .min(4, "Academic year is required (e.g. 2026-2027)")
    .max(20, "Academic year must be under 20 characters"),
  timezone: z.string().trim().min(2, "Timezone is required"),
});

export type InstituteOnboardingInput = z.infer<typeof instituteOnboardingSchema>;

export function generateInstituteSlug(name: string): string {
  const cleaned = name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return cleaned.length >= 2 ? cleaned : "coaching-institute";
}
