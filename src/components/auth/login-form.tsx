"use client";

import * as React from "react";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { createClient } from "@/lib/supabase/client";
import { loginSchema, type LoginInput } from "@/lib/validations/auth";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/alert";
import { GoogleSignInButton } from "@/components/auth/google-signin-button";
import { sanitizeRedirectPath } from "@/lib/auth/redirect";

interface LoginFormProps {
  nextPath?: string;
  initialError?: string;
  expectedRole?: "admin" | "tutor" | "student";
}

export function LoginForm({
  nextPath = "/dashboard",
  initialError,
  expectedRole,
}: LoginFormProps) {
  const [serverError, setServerError] = React.useState<string | null>(
    initialError ?? null
  );

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: "", password: "" },
  });

  async function onSubmit(values: LoginInput) {
    setServerError(null);
    try {
      const supabase = createClient();
      const { data, error } = await supabase.auth.signInWithPassword({
        email: values.email.trim(),
        password: values.password,
      });

      if (error) {
        setServerError(error.message || "Invalid email or password.");
        return;
      }

      if (!data.session) {
        setServerError(
          "Sign-in completed but no active session was returned. Please try again."
        );
        return;
      }

      if (expectedRole) {
        const { data: profile, error: profileError } = await supabase
          .from("profiles")
          .select("role, is_active")
          .eq("id", data.session.user.id)
          .maybeSingle();

        if (profileError || !profile || profile.role !== expectedRole) {
          await supabase.auth.signOut();
          const roleDenyMessage =
            expectedRole === "admin"
              ? "Access denied. This login is for Admins only. Please use the Teacher or Student login."
              : expectedRole === "tutor"
              ? "Access denied. This login is for Teachers only. Please use the Admin or Student login."
              : "Access denied. This login is for Students only. Please use the Admin or Teacher login.";
          setServerError(roleDenyMessage);
          return;
        }

        if (profile.is_active !== true) {
          await supabase.auth.signOut();
          setServerError(
            "Your account is currently inactive. Please contact your institute."
          );
          return;
        }
      }

      // Use hard navigation instead of router.push() so Supabase auth cookies
      // are sent cleanly to proxy.ts in standalone PWA mode on Cloudflare Workers.
      const fallback =
        expectedRole === "admin"
          ? "/admin/dashboard"
          : expectedRole === "tutor"
          ? "/teacher/dashboard"
          : expectedRole === "student"
          ? "/student/profile"
          : "/dashboard";
      const safeNext = sanitizeRedirectPath(nextPath, fallback);
      window.location.assign(safeNext);
    } catch (err) {
      setServerError(
        err instanceof Error
          ? err.message
          : "Network error while signing in. Please try again."
      );
    }
  }

  return (
    <div className="space-y-5">
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        <Input
          label="Email Address"
          type="email"
          autoComplete="email"
          autoCapitalize="none"
          autoCorrect="off"
          placeholder="you@example.com"
          required
          error={errors.email?.message}
          {...register("email")}
        />

        <div className="space-y-1.5">
          <Input
            label="Password"
            type="password"
            autoComplete="current-password"
            placeholder="••••••••"
            required
            error={errors.password?.message}
            {...register("password")}
          />
          <div className="flex justify-end">
            <Link
              href="/forgot-password"
              className="text-xs font-medium text-forest hover:underline"
            >
              Forgot password?
            </Link>
          </div>
        </div>

        {serverError && <Alert variant="error">{serverError}</Alert>}

        <Button type="submit" className="w-full" isLoading={isSubmitting}>
          Sign In
        </Button>
      </form>

      <div className="relative flex items-center" aria-hidden="true">
        <div className="flex-grow border-t border-border" />
        <span className="shrink-0 mx-3 text-[11px] font-semibold uppercase tracking-wider text-foreground-muted">
          OR
        </span>
        <div className="flex-grow border-t border-border" />
      </div>

      <GoogleSignInButton nextPath={nextPath} expectedRole={expectedRole} />
    </div>
  );
}
