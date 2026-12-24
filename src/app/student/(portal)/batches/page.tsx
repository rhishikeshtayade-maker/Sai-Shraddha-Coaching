import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { getStudentPortalData } from "@/lib/student/portal-data";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { StudentBatchCards } from "@/components/student/batch-cards";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "My Batches",
};

export default async function StudentBatchesPage() {
  const data = await getStudentPortalData();

  return (
    <div className="space-y-6">
      <PageHeader
        title="My Batches"
        description={`${data.institute.name} • ${data.enrolledBatches.length} enrolled batch(es)`}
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
          <CardTitle>Enrolled Batches &amp; Class Schedules</CardTitle>
          <CardDescription>
            All coaching batches you are currently enrolled in
          </CardDescription>
        </CardHeader>
        <CardContent>
          <StudentBatchCards batches={data.enrolledBatches} />
        </CardContent>
      </Card>
    </div>
  );
}
