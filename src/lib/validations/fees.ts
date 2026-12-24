import { z } from "zod";

export const FEE_FREQUENCIES = [
  "monthly",
  "quarterly",
  "half_yearly",
  "annual",
  "one_time",
  "custom",
] as const;
export type FeeFrequency = (typeof FEE_FREQUENCIES)[number];

export const PAYMENT_METHODS = [
  "cash",
  "upi",
  "bank_transfer",
  "cheque",
  "other",
] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  cash: "Cash",
  upi: "UPI",
  bank_transfer: "Bank Transfer",
  cheque: "Cheque",
  other: "Other",
};

export const FEE_FREQUENCY_LABELS: Record<FeeFrequency, string> = {
  monthly: "Monthly",
  quarterly: "Quarterly",
  half_yearly: "Half-Yearly",
  annual: "Annual",
  one_time: "One-Time",
  custom: "Custom Schedule",
};

export const createFeeStructureSchema = z.object({
  name: z.string().trim().min(2, "Fee structure name is required").max(160),
  classId: z.string().uuid("Select an academic class"),
  batchId: z.string().uuid().optional().or(z.literal("")),
  subject: z.string().trim().max(120).optional().or(z.literal("")),
  totalAmount: z.coerce.number().positive("Total fee must be greater than 0").max(10_000_000),
  paymentFrequency: z.enum(FEE_FREQUENCIES).default("one_time"),
  installmentCount: z.coerce.number().int().min(1).max(24).default(1),
  installments: z
    .array(
      z.object({
        installment_number: z.coerce.number().int().min(1),
        amount: z.coerce.number().positive(),
        due_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      })
    )
    .min(1, "At least one installment is required"),
  description: z.string().trim().max(1000).optional().or(z.literal("")),
  isActive: z.boolean().default(true),
});

export const assignFeeStructureSchema = z.object({
  feeStructureId: z.string().uuid("Invalid fee structure"),
  studentIds: z.array(z.string().uuid()).min(1, "Select at least one student"),
  discountAmount: z.coerce.number().min(0).max(10_000_000).default(0),
});

export const recordPaymentSchema = z.object({
  feeAccountId: z.string().uuid("Select a student fee account"),
  amount: z.coerce.number().positive("Amount must be greater than 0").max(10_000_000),
  paymentMethod: z.enum(PAYMENT_METHODS),
  paymentDate: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Select a valid payment date"),
  transactionReference: z.string().trim().max(120).optional().or(z.literal("")),
  remarks: z.string().trim().max(400).optional().or(z.literal("")),
  installmentId: z.string().uuid().optional().or(z.literal("")),
  allowAdvance: z.boolean().default(false),
  idempotencyKey: z.string().trim().min(8).max(100).optional(),
  proofPath: z.string().trim().max(500).optional().or(z.literal("")),
  proofMetadata: z
    .object({
      originalName: z.string().max(255).optional(),
      mimeType: z.string().max(100).optional(),
      sizeBytes: z.number().nonnegative().optional(),
    })
    .nullable()
    .optional(),
});

export const correctPaymentSchema = z.object({
  paymentId: z.string().uuid("Invalid payment ID"),
  action: z.enum(["correct", "reverse"]),
  newAmount: z.coerce.number().positive().optional(),
  reason: z.string().trim().min(3, "Correction reason is required").max(500),
});

export const feeSettingsSchema = z.object({
  receiptPrefix: z
    .string()
    .trim()
    .min(2, "Prefix must be 2–12 characters")
    .max(12)
    .regex(/^[A-Za-z0-9-]+$/, "Use only letters, numbers, or hyphens"),
  nextReceiptNumber: z.coerce.number().int().min(1).max(9_999_999),
  currency: z.literal("INR").default("INR"),
  defaultPaymentInstructions: z
    .string()
    .trim()
    .max(1000)
    .optional()
    .or(z.literal("")),
  receiptFooter: z.string().trim().min(2).max(500),
  authorizedSignatory: z.string().trim().min(2).max(120),
});

export const resetAllPaymentsSchema = z.object({
  confirmationText: z
    .string()
    .trim()
    .refine((val) => val === "RESET ALL PAYMENTS", {
      message: "Type RESET ALL PAYMENTS exactly to confirm.",
    }),
});

export type CreateFeeStructureInput = z.infer<typeof createFeeStructureSchema>;
export type AssignFeeStructureInput = z.infer<typeof assignFeeStructureSchema>;
export type RecordPaymentInput = z.infer<typeof recordPaymentSchema>;
export type CorrectPaymentInput = z.infer<typeof correctPaymentSchema>;
export type FeeSettingsInput = z.infer<typeof feeSettingsSchema>;
export type ResetAllPaymentsInput = z.infer<typeof resetAllPaymentsSchema>;
