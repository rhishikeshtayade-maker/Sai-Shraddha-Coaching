"use client";

import * as React from "react";
import Link from "next/link";
import { useForm, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { GraduationCap, BookOpenCheck } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { getAppUrl } from "@/lib/supabase/env";
import { signupSchema, type SignupInput } from "@/lib/validations/auth";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/alert";

export function SignupForm() {
  const [serverError, setServerError] = React.useState<string | null>(null);
  const [signedUpEmail, setSignedUpEmail] = React.useState<string | null>(null);

  const {
    register,
    control,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<SignupInput>({
    resolver: zodResolver(signupSchema),
    defaultValues: {
      fullName: "",
      roleIntent: "student",
      email: "",
      phone: "",
      password: "",
      confirmPassword: "",
    },
  });

  async function onSubmit(values: SignupInput) {
    setServerError(null);
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.signUp({
        email: values.email,
        password: values.password,
        options: {
          emailRedirectTo: `${getAppUrl()}/auth/callback?next=/onboarding`,
          data: {
            full_name: values.fullName,
            phone: values.phone || null,
            account_intent: values.roleIntent,
          },
        },
      });

      if (error) {
        setServerError(error.message);
        return;
      }

      setSignedUpEmail(values.email.trim());
    } catch (err) {
      setServerError(
        err instanceof Error ? err.message : "Unable to create account."
      );
    }
  }

  if (signedUpEmail) {
    return (
      <div className="space-y-4">
        <Alert variant="success" title="Account created!">
          Account created! Please check your email to verify, then sign in.
        </Alert>
        <p className="text-xs text-foreground-muted text-center break-all">
          Verification link sent to <strong className="text-foreground">{signedUpEmail}</strong>
        </p>
        <Link
          href="/login"
          className="w-full h-10 px-4 inline-flex items-center justify-center rounded-lg text-sm font-semibold bg-forest text-white hover:bg-forest-hover transition-colors"
        >
          Go to Sign In
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
      {serverError && <Alert variant="error">{serverError}</Alert>}

      <Input
        label="Full Name"
        type="text"
        autoComplete="name"
        placeholder="e.g. Rajesh Sharma"
        required
        error={errors.fullName?.message}
        {...register("fullName")}
      />

      <div className="space-y-1.5">
        <span className="block text-sm font-medium text-foreground">
          I am joining as <span className="text-danger">*</span>
        </span>
        <Controller
          control={control}
          name="roleIntent"
          render={({ field }) => (
            <div
              role="radiogroup"
              aria-label="I am joining as"
              className="grid grid-cols-2 gap-3"
            >
              <button
                type="button"
                role="radio"
                aria-checked={field.value === "student"}
                onClick={() => field.onChange("student")}
                className={`flex flex-col items-start gap-1.5 p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                  field.value === "student"
                    ? "bg-forest-soft border-forest text-foreground"
                    : "bg-surface border-border-strong text-foreground-secondary hover:bg-surface-muted"
                }`}
              >
                <div
                  className={`h-8 w-8 rounded-lg flex items-center justify-center ${
                    field.value === "student"
                      ? "bg-forest text-white"
                      : "bg-surface-muted text-foreground-muted"
                  }`}
                >
                  <GraduationCap className="h-4 w-4" aria-hidden="true" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-foreground">Student</p>
                  <p className="text-[11px] text-foreground-muted leading-snug">
                    Join with an institute code
                  </p>
                </div>
              </button>

              <button
                type="button"
                role="radio"
                aria-checked={field.value === "teacher"}
                onClick={() => field.onChange("teacher")}
                className={`flex flex-col items-start gap-1.5 p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                  field.value === "teacher"
                    ? "bg-forest-soft border-forest text-foreground"
                    : "bg-surface border-border-strong text-foreground-secondary hover:bg-surface-muted"
                }`}
              >
                <div
                  className={`h-8 w-8 rounded-lg flex items-center justify-center ${
                    field.value === "teacher"
                      ? "bg-forest text-white"
                      : "bg-surface-muted text-foreground-muted"
                  }`}
                >
                  <BookOpenCheck className="h-4 w-4" aria-hidden="true" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-foreground">Teacher</p>
                  <p className="text-[11px] text-foreground-muted leading-snug">
                    Set up or join an institute
                  </p>
                </div>
              </button>
            </div>
          )}
        />
        {errors.roleIntent?.message && (
          <p className="text-xs text-danger" role="alert">
            {errors.roleIntent.message}
          </p>
        )}
      </div>

      <Input
        label="Email Address"
        type="email"
        autoComplete="email"
        placeholder="you@example.com"
        required
        error={errors.email?.message}
        {...register("email")}
      />

      <Input
        label="Phone Number"
        type="tel"
        autoComplete="tel"
        placeholder="+91 98765 43210"
        hint="Optional."
        error={errors.phone?.message}
        {...register("phone")}
      />

      <Input
        label="Password"
        type="password"
        autoComplete="new-password"
        placeholder="Minimum 8 characters"
        required
        error={errors.password?.message}
        {...register("password")}
      />

      <Input
        label="Confirm Password"
        type="password"
        autoComplete="new-password"
        placeholder="Re-enter password"
        required
        error={errors.confirmPassword?.message}
        {...register("confirmPassword")}
      />

      <Button type="submit" className="w-full" isLoading={isSubmitting}>
        Create Account
      </Button>
    </form>
  );
}
