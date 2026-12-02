export default function StudentPortalLoading() {
  return (
    <div className="space-y-6 animate-pulse" aria-busy="true" aria-label="Loading student portal">
      <div className="flex items-center gap-4 pb-5 border-b border-border">
        <div className="h-12 w-12 rounded-full bg-surface-muted" />
        <div className="space-y-2">
          <div className="h-6 w-48 rounded bg-surface-muted" />
          <div className="h-4 w-64 rounded bg-surface-muted" />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[1, 2, 3, 4].map((i) => (
          <div
            key={i}
            className="h-28 rounded-xl border border-border bg-surface p-4 space-y-3"
          >
            <div className="h-3 w-24 rounded bg-surface-muted" />
            <div className="h-6 w-16 rounded bg-surface-muted" />
            <div className="h-3 w-32 rounded bg-surface-muted" />
          </div>
        ))}
      </div>

      <div className="h-56 rounded-xl border border-border bg-surface p-5 space-y-4">
        <div className="h-5 w-36 rounded bg-surface-muted" />
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="h-28 rounded-lg bg-surface-muted" />
          <div className="h-28 rounded-lg bg-surface-muted" />
        </div>
      </div>
    </div>
  );
}
