import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { GraduationCap, LogOut } from "lucide-react";
import { getDefaultPortalPath, requireAuth } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { signOutAction } from "@/lib/auth/actions";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert } from "@/components/ui/alert";
import { OnboardingSwitcher } from "@/components/onboarding/onboarding-switcher";
import { StudentOnboardingForm } from "@/components/onboarding/student-onboarding-form";

export const instant = false;

export const metadata: Metadata = {
  title: "Account Setup",
};

interface OnboardingPageProps {
  searchParams: Promise<{ portal?: string }>;
}

export default async function OnboardingPage({ searchParams }: OnboardingPageProps) {
  const ctx = await requireAuth();

  if (ctx.institute && ctx.profile.role !== "pending") {
    redirect(getDefaultPortalPath(ctx.profile, ctx.institute));
  }

  const params = await searchParams;
  const hasUnreadableInstitute = Boolean(ctx.profile.institute_id && !ctx.institute);

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const isStudentAccount =
    ctx.profile.role === "student" ||
    user?.user_metadata?.account_intent === "student" ||
    params.portal === "student";

  return (
    <div className="min-h-screen bg-background py-10 px-4 sm:px-6">
      <div className="max-w-xl mx-auto space-y-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-lg bg-forest text-white flex items-center justify-center">
              <GraduationCap className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <p className="text-sm font-bold text-foreground">GurukulDesk</p>
              <p className="text-xs text-foreground-muted">
                Signed in as {ctx.email}
              </p>
            </div>
          </div>

          <form action={signOutAction}>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md text-xs font-medium text-foreground-secondary hover:text-danger hover:bg-danger-soft border border-border bg-surface transition-colors cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Sign out</span>
            </button>
          </form>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-lg">
              {isStudentAccount
                ? "Join with Enrollment Code"
                : "Complete your account setup"}
            </CardTitle>
            <CardDescription>
              {isStudentAccount
                ? "Enter the enrollment code provided by your coaching institute to link your student account."
                : "Join an existing coaching institute with an enrollment code, or create a new institute workspace if you are the institute owner."}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {hasUnreadableInstitute ? (
              <Alert variant="warning" title="Database Permissions Update Required">
                Your institute is already created, but database table permissions
                need to be applied before the dashboard can load it. Run{" "}
                <code>supabase/migrations/20261201000003_fix_table_grants_and_onboarding.sql</code>{" "}
                in your Supabase SQL Editor, then refresh this page.
              </Alert>
            ) : isStudentAccount ? (
              <StudentOnboardingForm
                defaultFullName={ctx.profile.full_name}
                defaultPhone={ctx.profile.phone ?? ""}
              />
            ) : (
              <OnboardingSwitcher
                defaultEmail={ctx.email}
                defaultPhone={ctx.profile.phone ?? ""}
                allowInstituteCreation={true}
              />
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
