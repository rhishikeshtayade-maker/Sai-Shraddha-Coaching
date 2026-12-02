import Link from "next/link";
import { redirect } from "next/navigation";
import { Building2, GraduationCap, ArrowRight } from "lucide-react";
import { getAuthContext, getDefaultPortalPath } from "@/lib/auth/session";
import { getSupabaseEnv } from "@/lib/supabase/env";
import { Card, CardContent } from "@/components/ui/card";
import { Alert } from "@/components/ui/alert";

export const instant = false;

export default async function HomePage() {
  const ctx = await getAuthContext();
  if (ctx) {
    redirect(getDefaultPortalPath(ctx.profile, ctx.institute));
  }

  const { isConfigured } = getSupabaseEnv();

  return (
    <div className="min-h-screen bg-background flex flex-col justify-center py-12 px-4 sm:px-6">
      <div className="w-full max-w-3xl mx-auto space-y-8">
        {/* Brand Header */}
        <div className="text-center space-y-2.5">
          <div className="inline-flex items-center justify-center h-12 w-12 rounded-xl bg-forest text-white shadow-xs mx-auto">
            <GraduationCap className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
            GurukulDesk
          </h1>
          <p className="text-sm text-foreground-muted">
            Select your portal to continue
          </p>
        </div>

        {!isConfigured && (
          <Alert variant="warning" title="Supabase Not Configured">
            Add <code>NEXT_PUBLIC_SUPABASE_URL</code> and{" "}
            <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code> to <code>.env.local</code>.
          </Alert>
        )}

        {/* Two Portal Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
          {/* Admin Portal */}
          <Card className="flex flex-col justify-between">
            <CardContent className="p-6 flex flex-col justify-between h-full space-y-6">
              <div className="space-y-3">
                <div className="h-10 w-10 rounded-lg bg-forest-soft text-forest border border-sage-border flex items-center justify-center">
                  <Building2 className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                  <h2 className="text-lg font-semibold text-foreground">
                    Admin / Institute Portal
                  </h2>
                  <p className="text-sm text-foreground-muted mt-1 leading-relaxed">
                    Manage your institute, students, academics, and operations.
                  </p>
                </div>
              </div>

              <Link
                href="/admin/login"
                className="w-full h-11 px-4 inline-flex items-center justify-center gap-2 rounded-lg text-sm font-semibold bg-forest text-white hover:bg-forest-hover transition-colors shadow-xs"
              >
                <span>Admin Login</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </CardContent>
          </Card>

          {/* Student Portal */}
          <Card className="flex flex-col justify-between">
            <CardContent className="p-6 flex flex-col justify-between h-full space-y-6">
              <div className="space-y-3">
                <div className="h-10 w-10 rounded-lg bg-sage-soft text-forest border border-sage-border flex items-center justify-center">
                  <GraduationCap className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                  <h2 className="text-lg font-semibold text-foreground">
                    Student Portal
                  </h2>
                  <p className="text-sm text-foreground-muted mt-1 leading-relaxed">
                    Access your classes, attendance, results, and learning materials.
                  </p>
                </div>
              </div>

              <Link
                href="/student/login"
                className="w-full h-11 px-4 inline-flex items-center justify-center gap-2 rounded-lg text-sm font-semibold bg-sage-soft text-forest border border-sage-border hover:bg-sage-border/50 transition-colors"
              >
                <span>Student Login</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </CardContent>
          </Card>
        </div>

        <p className="text-center text-sm text-foreground-muted">
          New to GurukulDesk?{" "}
          <Link href="/signup" className="font-semibold text-forest hover:underline">
            Create an account
          </Link>
        </p>
      </div>
    </div>
  );
}
