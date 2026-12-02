import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getAuthContext, getDefaultPortalPath } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { getSupabaseEnv } from "@/lib/supabase/env";
import { signOutAction } from "@/lib/auth/actions";
import { AuthLayout } from "@/components/auth/auth-layout";
import { LoginForm } from "@/components/auth/login-form";

export const instant = false;

export const metadata: Metadata = {
  title: "Sign In",
};

interface LoginPageProps {
  searchParams: Promise<{ next?: string; error?: string }>;
}

const ERROR_MESSAGES: Record<string, string> = {
  auth_callback_failed: "Authentication link expired or invalid. Please sign in again.",
  oauth_cancelled: "Google sign-in was cancelled. You can try again below.",
  supabase_not_configured: "Supabase environment variables are missing.",
  unauthorized_role: "Your account does not have admin access to this workspace.",
  profile_missing:
    "Your account profile was not initialized. Please sign up again or ensure Phase 1 database migrations are applied.",
};

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const ctx = await getAuthContext();
  if (ctx) {
    redirect(getDefaultPortalPath(ctx.profile, ctx.institute));
  }

  const params = await searchParams;
  const initialError = params.error
    ? ERROR_MESSAGES[params.error] ?? "Authentication failed. Please try again."
    : undefined;

  let hasUnrecoveredSession = false;
  const { isConfigured } = getSupabaseEnv();
  if (isConfigured && params.error === "profile_missing") {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    hasUnrecoveredSession = Boolean(user);
  }

  return (
    <AuthLayout
      title="Welcome back"
      subtitle="Sign in to manage your coaching institute"
      footer={
        <>
          New to GurukulDesk?{" "}
          <Link href="/signup" className="font-semibold text-forest hover:underline">
            Create an institute account
          </Link>
        </>
      }
    >
      <LoginForm nextPath={params.next} initialError={initialError} />
      {hasUnrecoveredSession && (
        <form action={signOutAction} className="mt-4 pt-4 border-t border-border">
          <button
            type="submit"
            className="w-full h-9 px-3 rounded-lg text-xs font-medium text-foreground-secondary hover:text-danger hover:bg-danger-soft border border-border-strong bg-surface transition-colors cursor-pointer"
          >
            Sign out of current session
          </button>
        </form>
      )}
    </AuthLayout>
  );
}
