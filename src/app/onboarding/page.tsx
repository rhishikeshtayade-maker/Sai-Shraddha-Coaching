import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LogOut } from "lucide-react";
import { InstituteLogo } from "@/components/brand/institute-logo";
import { getDefaultPortalPath, requireAuth } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { signOutAction } from "@/lib/auth/actions";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert } from "@/components/ui/alert";
import { OnboardingSwitcher } from "@/components/onboarding/onboarding-switcher";
import { StudentOnboardingForm } from "@/components/onboarding/student-onboarding-form";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Account Setup",
};

interface OnboardingPageProps {
  searchParams: Promise<{ portal?: string; mode?: string }>;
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
    params.portal === "student" ||
    params.mode === "student";

  const allowInstituteCreation =
    !isStudentAccount && params.mode === "create-institute";

  return (
    <div className="min-h-screen bg-background py-10 px-4 sm:px-6">
      <div className="max-w-xl mx-auto space-y-6">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <InstituteLogo size="sm" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold text-foreground truncate">
                Sai Shraddha Coaching
              </p>
              <p className="text-xs text-foreground-muted truncate">
                Signed in as {ctx.email}
              </p>
            </div>
          </div>

          <form action={signOutAction} className="shrink-0">
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md text-xs font-medium text-foreground-secondary hover:text-danger hover:bg-danger-soft border border-border bg-surface transition-colors cursor-pointer whitespace-nowrap"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Sign out</span>
            </button>
          </form>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-lg">
              {allowInstituteCreation
                ? "Complete your account setup"
                : "Join with Enrollment Code"}
            </CardTitle>
            <CardDescription>
              {isStudentAccount
                ? "Enter the enrollment code provided by your coaching institute to link your student account."
                : allowInstituteCreation
                ? "Join an existing coaching institute with an enrollment code, or create a new institute workspace if you are the institute owner."
                : "Enter the enrollment code provided by your coaching institute to join as a student or invited tutor."}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {hasUnreadableInstitute ? (
              <Alert variant="warning" title="Setup Could Not Be Loaded">
                Your institute account exists, but we couldn&apos;t load your
                workspace details right now. Please refresh this page in a
                moment or contact support if the issue continues.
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
                allowInstituteCreation={allowInstituteCreation}
              />
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
