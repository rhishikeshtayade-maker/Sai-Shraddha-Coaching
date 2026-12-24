"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { KeyRound } from "lucide-react";
import {
  redeemEnrollmentCodeSchema,
  type RedeemEnrollmentCodeInput,
} from "@/lib/validations/enrollment";
import { redeemEnrollmentCodeAction } from "@/lib/actions/enrollment";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/alert";

export function RedeemCodeForm() {
  const router = useRouter();
  const [serverError, setServerError] = React.useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<RedeemEnrollmentCodeInput>({
    resolver: zodResolver(redeemEnrollmentCodeSchema),
    defaultValues: { code: "" },
  });

  async function onSubmit(values: RedeemEnrollmentCodeInput) {
    setServerError(null);
    const result = await redeemEnrollmentCodeAction(values);

    if (!result.success) {
      setServerError(result.error ?? "Unable to redeem enrollment code.");
      return;
    }

    const role = result.data?.role;
    if (role === "student") {
      router.push("/student/profile");
    } else if (role === "tutor") {
      router.push("/teacher/dashboard");
    } else if (role === "admin") {
      router.push("/admin/dashboard");
    } else {
      setServerError(
        "Parent portal accounts are no longer supported. Please contact your institute."
      );
      return;
    }
    router.refresh();
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
      {serverError && <Alert variant="error">{serverError}</Alert>}

      <Input
        label="Institute Enrollment Code"
        placeholder="e.g. GD-8F3K-9P2M"
        required
        className="font-mono uppercase"
        hint="Ask your coaching institute tutor/admin for your unique single-use enrollment code."
        error={errors.code?.message}
        {...register("code")}
      />

      <Button type="submit" size="lg" className="w-full" isLoading={isSubmitting}>
        <KeyRound className="h-4 w-4" aria-hidden="true" />
        <span>Verify Code &amp; Link Account</span>
      </Button>
    </form>
  );
}
