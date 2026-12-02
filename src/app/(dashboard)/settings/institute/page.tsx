import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { requireAdminWithInstitute } from "@/lib/auth/session";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { InstituteForm } from "@/components/onboarding/onboarding-form";

export const metadata: Metadata = {
  title: "Institute Profile",
};

export default async function InstituteSettingsPage() {
  const ctx = await requireAdminWithInstitute();
  const { institute } = ctx;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Institute Profile"
        description="Manage your coaching institute contact information, academic year, and timezone."
        actions={
          <Link
            href="/admin/dashboard"
            className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg text-sm font-medium bg-surface border border-border-strong text-foreground hover:bg-surface-muted transition-colors"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Back to Dashboard</span>
          </Link>
        }
      />

      <div className="max-w-2xl">
        <Card>
          <CardHeader>
            <CardTitle>Institute Details</CardTitle>
            <CardDescription>
              Slug: <code className="font-mono text-xs">{institute.slug}</code>
            </CardDescription>
          </CardHeader>
          <CardContent>
            <InstituteForm
              mode="edit"
              defaultValues={{
                name: institute.name,
                phone: institute.phone ?? "",
                email: institute.email ?? "",
                city: institute.city ?? "",
                address: institute.address ?? "",
                academicYear: institute.academic_year,
                timezone: institute.timezone,
              }}
            />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
