import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getAuthContext, getDefaultPortalPath } from "@/lib/auth/session";
import { signOutAction } from "@/lib/auth/actions";
import { AuthLayout } from "@/components/auth/auth-layout";
import { LoginForm } from "@/components/auth/login-form";
import { sanitizeRedirectPath } from "@/lib/auth/redirect";
import { Alert } from "@/components/ui/alert";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Admin Login",
};

interface AdminLoginPageProps {
  searchParams: Promise<{ next?: string; error?: string }>;
}

const ERROR_MESSAGES: Record<string, string> = {
  auth_callback_failed: "Authentication link expired or invalid. Please sign in again.",
  oauth_cancelled: "Google sign-in was cancelled. You can try again below.",
  supabase_not_configured:
    "Authentication service is temporarily unavailable. Please contact the institute.",
  unauthorized_role: "Your account does not have administrator access.",
  admin_only:
    "Access denied. This login is for Admins only. Please use the Teacher or Student login.",
  inactive_account:
    "Your admin account is currently inactive. Please contact support.",
  profile_missing:
    "Your account profile could not be loaded. Please try signing in again or contact support.",
};

export default async function AdminLoginPage({ searchParams }: AdminLoginPageProps) {
  const ctx = await getAuthContext();
  if (ctx) {
    if (ctx.profile.role === "admin" || ctx.profile.role === "tutor" || ctx.profile.role === "pending" || !ctx.institute) {
      redirect(getDefaultPortalPath(ctx.profile, ctx.institute));
    }

    const activePortal = getDefaultPortalPath(ctx.profile, ctx.institute);
    const roleLabel = ctx.profile.role === "student" ? "Student" : "Parent";

    return (
      <AuthLayout
        title="Admin / Institute Portal"
        subtitle="You are currently signed in with a different role"
      >
        <div className="space-y-4">
          <Alert variant="info" title={`Signed in as ${roleLabel}`}>
            You are currently signed in as{" "}
            <strong>{ctx.profile.full_name || ctx.email}</strong> ({roleLabel}).
            Sign out to log in with an institute admin account.
          </Alert>
          <div className="flex flex-col gap-2.5">
            <form action={signOutAction}>
              <button
                type="submit"
                className="w-full h-10 px-4 rounded-lg text-sm font-semibold bg-forest text-white hover:bg-forest-hover transition-colors cursor-pointer"
              >
                Sign out to switch account
              </button>
            </form>
            <Link
              href={activePortal}
              className="w-full h-10 px-4 inline-flex items-center justify-center rounded-lg text-sm font-medium bg-surface border border-border-strong text-foreground hover:bg-surface-muted transition-colors"
            >
              Go to {roleLabel} Portal
            </Link>
          </div>
        </div>
      </AuthLayout>
    );
  }

  const params = await searchParams;
  const initialError = params.error
    ? ERROR_MESSAGES[params.error] ?? "Authentication failed. Please try again."
    : undefined;

  const safeNext = sanitizeRedirectPath(params.next, "/admin/dashboard");

  return (
    <AuthLayout
      title="Admin / Institute Portal"
      subtitle="Sign in to manage your coaching institute"
      footer={
        <div className="space-y-1.5">
          <p className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1">
            <Link href="/teacher/login" className="font-semibold text-forest hover:underline">
              Teacher Login
            </Link>
            <span aria-hidden="true">•</span>
            <Link href="/student/login" className="font-semibold text-forest hover:underline">
              Student Login
            </Link>
          </p>
          <p>
            New institute?{" "}
            <Link href="/onboarding?mode=create-institute" className="font-semibold text-forest hover:underline">
              Create New Institute
            </Link>{" "}
            or{" "}
            <Link href="/signup" className="font-semibold text-forest hover:underline">
              Create an account
            </Link>
          </p>
        </div>
      }
    >
      <LoginForm
        nextPath={safeNext}
        initialError={initialError}
        expectedRole="admin"
      />
    </AuthLayout>
  );
}
