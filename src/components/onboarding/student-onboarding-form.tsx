"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowRight, KeyRound, ArrowLeft } from "lucide-react";
import {
  studentOnboardingDetailsSchema,
  redeemEnrollmentCodeSchema,
  type StudentOnboardingDetailsInput,
  type RedeemEnrollmentCodeInput,
} from "@/lib/validations/enrollment";
import { completeStudentBatchEnrollmentAction } from "@/lib/actions/enrollment";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/alert";

interface StudentOnboardingFormProps {
  defaultFullName?: string;
  defaultPhone?: string;
}

export function StudentOnboardingForm({
  defaultFullName = "",
  defaultPhone = "",
}: StudentOnboardingFormProps) {
  const router = useRouter();
  const [step, setStep] = React.useState<"details" | "code">("details");
  const [savedDetails, setSavedDetails] =
    React.useState<StudentOnboardingDetailsInput | null>(null);
  const [serverError, setServerError] = React.useState<string | null>(null);

  const detailsForm = useForm<StudentOnboardingDetailsInput>({
    resolver: zodResolver(studentOnboardingDetailsSchema),
    defaultValues: {
      fullName: defaultFullName,
      classGrade: "",
      phone: defaultPhone,
    },
  });

  const codeForm = useForm<RedeemEnrollmentCodeInput>({
    resolver: zodResolver(redeemEnrollmentCodeSchema),
    defaultValues: {
      code: "",
    },
  });

  function handleDetailsSubmit(values: StudentOnboardingDetailsInput) {
    setServerError(null);
    setSavedDetails(values);
    setStep("code");
  }

  async function handleCodeSubmit(values: RedeemEnrollmentCodeInput) {
    if (!savedDetails) {
      setStep("details");
      return;
    }

    setServerError(null);
    const result = await completeStudentBatchEnrollmentAction({
      ...savedDetails,
      code: values.code,
    });

    if (!result.success) {
      setServerError(result.error ?? "Unable to complete enrollment.");
      return;
    }

    router.push("/student/dashboard");
    router.refresh();
  }

  if (step === "details") {
    return (
      <form
        onSubmit={detailsForm.handleSubmit(handleDetailsSubmit)}
        className="space-y-4"
        noValidate
      >
        <div className="text-xs font-medium text-forest bg-forest-soft border border-sage-border rounded-lg px-3 py-2">
          Step 1 of 2 — Enter your student details
        </div>

        <Input
          label="Full Name"
          placeholder="e.g. Aarav Kulkarni"
          required
          error={detailsForm.formState.errors.fullName?.message}
          {...detailsForm.register("fullName")}
        />

        <Input
          label="Class / Grade"
          placeholder="e.g. Class 10"
          required
          error={detailsForm.formState.errors.classGrade?.message}
          {...detailsForm.register("classGrade")}
        />

        <Input
          label="Phone Number"
          type="tel"
          placeholder="+91 98765 43210"
          required
          error={detailsForm.formState.errors.phone?.message}
          {...detailsForm.register("phone")}
        />

        <Button type="submit" size="lg" className="w-full">
          <span>Continue to Enrollment Code</span>
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Button>
      </form>
    );
  }

  return (
    <form
      onSubmit={codeForm.handleSubmit(handleCodeSubmit)}
      className="space-y-4"
      noValidate
    >
      <div className="text-xs font-medium text-forest bg-forest-soft border border-sage-border rounded-lg px-3 py-2">
        Step 2 of 2 — Enter your batch enrollment code
      </div>

      {serverError && <Alert variant="error">{serverError}</Alert>}

      {savedDetails && (
        <div className="flex items-center justify-between gap-3 p-3 rounded-lg bg-surface-muted/60 border border-border text-xs">
          <div className="min-w-0">
            <p className="font-semibold text-foreground truncate">
              {savedDetails.fullName}
            </p>
            <p className="text-foreground-muted truncate">
              {savedDetails.classGrade} • {savedDetails.phone}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setServerError(null);
              setStep("details");
            }}
            className="inline-flex items-center gap-1 text-xs font-medium text-forest hover:underline shrink-0 cursor-pointer"
          >
            <ArrowLeft className="h-3 w-3" aria-hidden="true" />
            <span>Edit</span>
          </button>
        </div>
      )}

      <Input
        label="Batch Enrollment Code"
        placeholder="e.g. STU-8F3K-9P2M"
        required
        className="font-mono uppercase"
        hint="Enter the enrollment code given by your coaching institute for your batch."
        error={codeForm.formState.errors.code?.message}
        {...codeForm.register("code")}
      />

      <Button
        type="submit"
        size="lg"
        className="w-full"
        isLoading={codeForm.formState.isSubmitting}
      >
        <KeyRound className="h-4 w-4" aria-hidden="true" />
        <span>Complete Enrollment</span>
      </Button>
    </form>
  );
}
