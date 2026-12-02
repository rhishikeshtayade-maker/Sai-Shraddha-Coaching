import type { Metadata } from "next";
import { GraduationCap, LogOut, Users } from "lucide-react";
import { requireParentPortal } from "@/lib/auth/session";
import { signOutAction } from "@/lib/auth/actions";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";

export const instant = false;

export const metadata: Metadata = {
  title: "Parent Portal",
};

export default async function ParentPortalPage() {
  const ctx = await requireParentPortal();

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border bg-surface">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-9 w-9 rounded-lg bg-forest text-white flex items-center justify-center shrink-0">
              <GraduationCap className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-bold text-foreground truncate">
                {ctx.institute.name}
              </p>
              <p className="text-xs text-foreground-muted">Parent Portal</p>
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
      </header>

      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        <h1 className="text-xl sm:text-2xl font-bold text-foreground">
          Welcome, {ctx.profile.full_name || "Parent"}
        </h1>

        <Card>
          <CardHeader>
            <CardTitle>Linked Students</CardTitle>
            <CardDescription>
              View attendance, test results, and fee history for your linked children
            </CardDescription>
          </CardHeader>
          <CardContent>
            <EmptyState
              icon={Users}
              title="Parent Portal features unlock in upcoming phases"
              description="Your account is verified for this institute. Linked student attendance, test results, and fee records will appear here."
            />
          </CardContent>
        </Card>
      </main>
    </div>
  );
}
