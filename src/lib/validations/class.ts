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

export const EDUCATION_BOARDS = ["CBSE", "STATE"] as const;
export type EducationBoard = (typeof EDUCATION_BOARDS)[number];

export const EDUCATION_BOARD_LABELS: Record<EducationBoard, string> = {
  CBSE: "CBSE Board",
  STATE: "State Board",
};

export const EDUCATION_BOARD_OPTIONS = [
  { value: "CBSE", label: "CBSE Board" },
  { value: "STATE", label: "State Board" },
] as const;

export function formatEducationBoard(
  board: string | null | undefined,
  fallbackSection?: string | null
): string | null {
  if (board === "CBSE") return EDUCATION_BOARD_LABELS.CBSE;
  if (board === "STATE") return EDUCATION_BOARD_LABELS.STATE;
  if (fallbackSection) return `Section ${fallbackSection}`;
  return null;
}

export function formatClassLabel(cls: {
  name: string;
  board?: string | null;
  section?: string | null;
}): string {
  const qualifier = formatEducationBoard(cls.board, cls.section);
  return qualifier ? `${cls.name} (${qualifier})` : cls.name;
}

export const classFormSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Class name is required")
    .max(60, "Class name must be under 60 characters"),
  board: z.enum(EDUCATION_BOARDS, {
    message: "Select an Education Board",
  }),
  academicYear: z
    .string()
    .trim()
    .min(4, "Academic year is required (e.g. 2026-2027)")
    .max(20, "Academic year must be under 20 characters"),
  status: z.enum(["active", "archived"]),
});

export type ClassFormInput = z.infer<typeof classFormSchema>;
