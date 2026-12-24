import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getAuthContext, getDefaultPortalPath } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { getSupabaseEnv } from "@/lib/supabase/env";
import { signOutAction } from "@/lib/auth/actions";
import { AuthLayout } from "@/components/auth/auth-layout";
import { LoginForm } from "@/components/auth/login-form";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Sign In",
};

interface LoginPageProps {
  searchParams: Promise<{ next?: string; error?: string }>;
}

const ERROR_MESSAGES: Record<string, string> = {
  auth_callback_failed: "Authentication link expired or invalid. Please sign in again.",
  oauth_cancelled: "Google sign-in was cancelled. You can try again below.",
  supabase_not_configured:
    "Authentication service is temporarily unavailable. Please contact the institute.",
  unauthorized_role: "Your account does not have admin access to this workspace.",
  portal_unavailable:
    "This account type does not have an active portal. Please contact the institute.",
  profile_missing:
    "Your account profile could not be loaded. Please try signing in again or contact your institute.",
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
      subtitle="Choose your portal or sign in below"
      footer={
        <>
          New to Sai Shraddha Coaching?{" "}
          <Link href="/signup" className="font-semibold text-forest hover:underline">
            Create an institute account
          </Link>
        </>
      }
    >
      <div
        role="navigation"
        aria-label="Choose login portal"
        className="grid grid-cols-3 gap-1.5 mb-5 p-1 rounded-xl bg-surface-muted border border-border"
      >
        <Link
          href="/admin/login"
          className="h-9 px-2 rounded-lg inline-flex items-center justify-center text-xs font-semibold text-foreground-secondary hover:text-forest hover:bg-surface transition-colors"
        >
          Admin
        </Link>
        <Link
          href="/teacher/login"
          className="h-9 px-2 rounded-lg inline-flex items-center justify-center text-xs font-semibold text-foreground-secondary hover:text-forest hover:bg-surface transition-colors"
        >
          Teacher
        </Link>
        <Link
          href="/student/login"
          className="h-9 px-2 rounded-lg inline-flex items-center justify-center text-xs font-semibold text-foreground-secondary hover:text-forest hover:bg-surface transition-colors"
        >
          Student
        </Link>
      </div>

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
