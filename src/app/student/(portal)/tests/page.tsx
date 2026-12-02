import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, FileSpreadsheet } from "lucide-react";
import { getStudentPortalData } from "@/lib/student/portal-data";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";

export const instant = false;

export const metadata: Metadata = {
  title: "Tests & Results",
};

export default async function StudentTestsPage() {
  const data = await getStudentPortalData();

  return (
    <div className="space-y-6">
      <PageHeader
        title="Tests & Results"
        description={`${data.institute.name} • Academic Year ${data.institute.academic_year}`}
        actions={
          <Link
            href="/student/dashboard"
            className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg text-sm font-medium bg-surface border border-border-strong text-foreground hover:bg-surface-muted transition-colors"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Back to Dashboard</span>
          </Link>
        }
      />

      <Card>
        <CardHeader>
          <CardTitle>Assessments &amp; Published Scores</CardTitle>
          <CardDescription>
            Upcoming coaching tests, marks obtained, and performance trends
          </CardDescription>
        </CardHeader>
        <CardContent>
          <EmptyState
            icon={FileSpreadsheet}
            title="Tests & results not available yet"
            description="Upcoming test schedules and published marks will appear here once Test Management is enabled in Phase 4."
            actionLabel="View My Batches"
            actionHref="/student/batches"
          />
        </CardContent>
      </Card>
    </div>
  );
}
