import { Card, CardContent } from "@/components/ui/card";

export default function AdminDashboardLoading() {
  return (
    <div className="space-y-6 animate-pulse" aria-busy="true" aria-label="Loading dashboard">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="space-y-2">
          <div className="h-7 w-48 rounded-md bg-surface-muted" />
          <div className="h-4 w-64 rounded-md bg-surface-muted" />
        </div>
        <div className="flex gap-2">
          <div className="h-9 w-28 rounded-lg bg-surface-muted" />
          <div className="h-9 w-28 rounded-lg bg-surface-muted" />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {Array.from({ length: 7 }).map((_, idx) => (
          <Card key={idx}>
            <CardContent className="p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-2 flex-1">
                  <div className="h-3.5 w-28 rounded bg-surface-muted" />
                  <div className="h-7 w-20 rounded bg-surface-muted" />
                </div>
                <div className="h-9 w-9 rounded-lg bg-surface-muted shrink-0" />
              </div>
              <div className="h-3 w-36 rounded bg-surface-muted mt-3" />
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardContent className="p-5 space-y-3">
            <div className="h-5 w-40 rounded bg-surface-muted" />
            <div className="h-20 w-full rounded bg-surface-muted" />
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-5 space-y-3">
            <div className="h-5 w-40 rounded bg-surface-muted" />
            <div className="h-20 w-full rounded bg-surface-muted" />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
