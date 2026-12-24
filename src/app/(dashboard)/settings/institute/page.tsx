import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { requireAdminWithInstitute } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { InstituteForm } from "@/components/onboarding/onboarding-form";
import {
  ManageAdminsSection,
  type InstituteAdminItem,
} from "@/components/settings/manage-admins-section";
import { MasterResetDangerZone } from "@/components/settings/master-reset-danger-zone";

export const metadata: Metadata = {
  title: "Institute Profile",
};

export default async function InstituteSettingsPage() {
  const ctx = await requireAdminWithInstitute();
  const { institute } = ctx;

  const supabase = await createClient();
  const { data: adminRows, error: adminsError } = await supabase
    .from("profiles")
    .select("id, full_name, email, is_active, created_at")
    .eq("institute_id", institute.id)
    .eq("role", "admin")
    .order("created_at", { ascending: true });

  if (adminsError) {
    console.error(
      "[settings:institute] failed to load institute admins:",
      adminsError.code,
      adminsError.message
    );
  }

  const admins = (adminRows ?? []) as InstituteAdminItem[];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Institute Profile"
        description="Manage your coaching institute contact information, academic year, timezone, and administrators."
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

      <div className="max-w-2xl space-y-6">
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

        <ManageAdminsSection
          currentUserId={ctx.userId}
          admins={admins}
          loadError={adminsError ? adminsError.message : null}
        />

        <MasterResetDangerZone instituteName={institute.name} />
      </div>
    </div>
  );
}
