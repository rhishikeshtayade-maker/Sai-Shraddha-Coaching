"use client";

import * as React from "react";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { createClient } from "@/lib/supabase/client";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/alert";

const resetPasswordSchema = z
  .object({
    password: z
      .string()
      .min(8, "Password must be at least 8 characters long."),
    confirmPassword: z.string().min(1, "Please confirm your new password."),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Passwords do not match.",
    path: ["confirmPassword"],
  });

type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;

export function ResetPasswordForm() {
  const [serverError, setServerError] = React.useState<string | null>(null);
  const [updated, setUpdated] = React.useState(false);
  const [checkingSession, setCheckingSession] = React.useState(true);
  const [hasSession, setHasSession] = React.useState(false);

  React.useEffect(() => {
    let active = true;
    const supabase = createClient();
    supabase.auth
      .getUser()
      .then(({ data: { user } }) => {
        if (!active) return;
        setHasSession(Boolean(user));
      })
      .catch(() => {
        if (!active) return;
        setHasSession(false);
      })
      .finally(() => {
        if (!active) return;
        setCheckingSession(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ResetPasswordInput>({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: { password: "", confirmPassword: "" },
  });

  async function onSubmit(values: ResetPasswordInput) {
    setServerError(null);
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.updateUser({
        password: values.password,
      });

      if (error) {
        setServerError(
          error.message || "Unable to update your password. Please try again."
        );
        return;
      }

      setUpdated(true);
    } catch (err) {
      setServerError(
        err instanceof Error
          ? err.message
          : "Network error while updating password. Please try again."
      );
    }
  }

  if (checkingSession) {
    return (
      <p className="text-sm text-foreground-muted text-center py-4">
        Verifying your reset session…
      </p>
    );
  }

  if (updated) {
    return (
      <div className="space-y-4">
        <Alert variant="success" title="Password updated">
          Your password has been updated successfully. You can now sign in with
          your new password.
        </Alert>
        <Link
          href="/login"
          className="w-full h-10 px-4 inline-flex items-center justify-center rounded-lg text-sm font-semibold bg-forest text-white hover:bg-forest-hover transition-colors"
        >
          Go to Sign In
        </Link>
      </div>
    );
  }

  if (!hasSession) {
    return (
      <div className="space-y-4">
        <Alert variant="warning" title="Reset link required">
          This password reset link is missing or has expired. Please request a
          new reset link.
        </Alert>
        <Link
          href="/forgot-password"
          className="w-full h-10 px-4 inline-flex items-center justify-center rounded-lg text-sm font-semibold bg-forest text-white hover:bg-forest-hover transition-colors"
        >
          Request New Reset Link
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
      {serverError && <Alert variant="error">{serverError}</Alert>}

      <Input
        label="New Password"
        type="password"
        autoComplete="new-password"
        placeholder="Minimum 8 characters"
        required
        error={errors.password?.message}
        {...register("password")}
      />

      <Input
        label="Confirm New Password"
        type="password"
        autoComplete="new-password"
        placeholder="Re-enter new password"
        required
        error={errors.confirmPassword?.message}
        {...register("confirmPassword")}
      />

      <Button type="submit" className="w-full" isLoading={isSubmitting}>
        Update Password
      </Button>
    </form>
  );
}
