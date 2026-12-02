import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getAuthContext, getDefaultPortalPath } from "@/lib/auth/session";
import { signOutAction } from "@/lib/auth/actions";
import { AuthLayout } from "@/components/auth/auth-layout";
import { LoginForm } from "@/components/auth/login-form";
import { Alert } from "@/components/ui/alert";

export const instant = false;

export const metadata: Metadata = {
  title: "Student Login",
};

interface StudentLoginPageProps {
  searchParams: Promise<{ next?: string; error?: string }>;
}

const ERROR_MESSAGES: Record<string, string> = {
  auth_callback_failed: "Authentication link expired or invalid. Please sign in again.",
  oauth_cancelled: "Google sign-in was cancelled. You can try again below.",
  supabase_not_configured: "Supabase environment variables are missing.",
  unauthorized_role: "This login is for student accounts.",
  profile_missing:
    "Your account profile was not initialized. Please try again.",
};

export default async function StudentLoginPage({
  searchParams,
}: StudentLoginPageProps) {
  const ctx = await getAuthContext();
  if (ctx) {
    if (ctx.profile.role === "student" || ctx.profile.role === "pending" || !ctx.institute) {
      redirect(getDefaultPortalPath(ctx.profile, ctx.institute));
    }

    const activePortal = getDefaultPortalPath(ctx.profile, ctx.institute);
    const roleLabel =
      ctx.profile.role === "tutor"
        ? "Teacher"
        : ctx.profile.role === "admin"
        ? "Admin"
        : "Parent";

    return (
      <AuthLayout
        title="Student Portal"
        subtitle="You are currently signed in with a different role"
      >
        <div className="space-y-4">
          <Alert variant="info" title={`Signed in as ${roleLabel}`}>
            You are currently signed in as{" "}
            <strong>{ctx.profile.full_name || ctx.email}</strong> ({roleLabel}).
            Sign out to log in with a student account.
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

  const safeNext =
    params.next && params.next.startsWith("/") ? params.next : "/student/dashboard";

  return (
    <AuthLayout
      title="Student Portal"
      subtitle="Sign in to view your batches, schedule, and academic records"
      footer={
        <div className="space-y-1.5">
          <p>
            Institute admin or tutor?{" "}
            <Link href="/admin/login" className="font-semibold text-forest hover:underline">
              Go to Admin Login
            </Link>
          </p>
          <p>
            Have an enrollment code?{" "}
            <Link href="/signup" className="font-semibold text-forest hover:underline">
              Create an account
            </Link>
          </p>
        </div>
      }
    >
      <LoginForm nextPath={safeNext} initialError={initialError} />
    </AuthLayout>
  );
}
