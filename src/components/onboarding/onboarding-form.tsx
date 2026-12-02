"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  instituteOnboardingSchema,
  type InstituteOnboardingInput,
} from "@/lib/validations/institute";
import { createInstituteAction, updateInstituteAction } from "@/lib/auth/actions";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/alert";

const TIMEZONE_OPTIONS = [
  { value: "Asia/Kolkata", label: "Asia/Kolkata (IST, UTC+5:30)" },
  { value: "Asia/Dubai", label: "Asia/Dubai (GST, UTC+4:00)" },
  { value: "Asia/Singapore", label: "Asia/Singapore (SGT, UTC+8:00)" },
  { value: "Europe/London", label: "Europe/London (GMT/BST)" },
  { value: "America/New_York", label: "America/New_York (EST/EDT)" },
];

interface InstituteFormProps {
  mode: "onboarding" | "edit";
  defaultValues?: Partial<InstituteOnboardingInput>;
}

export function InstituteForm({ mode, defaultValues }: InstituteFormProps) {
  const router = useRouter();
  const [serverError, setServerError] = React.useState<string | null>(null);
  const [savedMessage, setSavedMessage] = React.useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<InstituteOnboardingInput>({
    resolver: zodResolver(instituteOnboardingSchema),
    defaultValues: {
      name: defaultValues?.name ?? "",
      phone: defaultValues?.phone ?? "",
      email: defaultValues?.email ?? "",
      city: defaultValues?.city ?? "",
      address: defaultValues?.address ?? "",
      academicYear: defaultValues?.academicYear ?? "2026-2027",
      timezone: defaultValues?.timezone ?? "Asia/Kolkata",
    },
  });

  async function onSubmit(values: InstituteOnboardingInput) {
    setServerError(null);
    setSavedMessage(null);

    const result =
      mode === "onboarding"
        ? await createInstituteAction(values)
        : await updateInstituteAction(values);

    if (!result.success) {
      setServerError(result.error ?? "Something went wrong. Please try again.");
      return;
    }

    if (mode === "onboarding") {
      router.push("/admin/dashboard");
      router.refresh();
    } else {
      setSavedMessage("Institute profile updated successfully.");
      router.refresh();
    }
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-5" noValidate>
      {serverError && <Alert variant="error">{serverError}</Alert>}
      {savedMessage && <Alert variant="success">{savedMessage}</Alert>}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="sm:col-span-2">
          <Input
            label="Coaching Institute Name"
            placeholder="e.g. Vidya Academy of Mathematics"
            required
            error={errors.name?.message}
            {...register("name")}
          />
        </div>

        <Input
          label="Contact Phone"
          type="tel"
          placeholder="+91 98765 43210"
          error={errors.phone?.message}
          {...register("phone")}
        />

        <Input
          label="Institute Email"
          type="email"
          placeholder="office@vidyaacademy.in"
          error={errors.email?.message}
          {...register("email")}
        />

        <Input
          label="City"
          placeholder="e.g. Pune"
          error={errors.city?.message}
          {...register("city")}
        />

        <Input
          label="Academic Year"
          placeholder="2026-2027"
          required
          error={errors.academicYear?.message}
          {...register("academicYear")}
        />

        <div className="sm:col-span-2">
          <Input
            label="Institute Address"
            placeholder="Street, landmark, locality"
            error={errors.address?.message}
            {...register("address")}
          />
        </div>

        {mode === "edit" && (
          <div className="sm:col-span-2">
            <Select
              label="Timezone"
              required
              options={TIMEZONE_OPTIONS}
              hint="Used for attendance dates, class schedules, and fee reminders."
              error={errors.timezone?.message}
              {...register("timezone")}
            />
          </div>
        )}
      </div>

      <div className="pt-2 flex justify-end">
        <Button type="submit" size="lg" isLoading={isSubmitting}>
          {mode === "onboarding"
            ? "Complete Setup & Open Dashboard"
            : "Save Institute Profile"}
        </Button>
      </div>
    </form>
  );
}
