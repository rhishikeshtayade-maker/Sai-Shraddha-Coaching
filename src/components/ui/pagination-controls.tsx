import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";

interface PaginationControlsProps {
  currentPage: number;
  totalPages: number;
  totalCount: number;
  startItem: number;
  endItem: number;
  prevHref: string;
  nextHref: string;
  label?: string;
}

export function PaginationControls({
  currentPage,
  totalPages,
  totalCount,
  startItem,
  endItem,
  prevHref,
  nextHref,
  label = "records",
}: PaginationControlsProps) {
  if (totalCount === 0) return null;

  const hasPrev = currentPage > 1;
  const hasNext = currentPage < totalPages;

  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2">
      <p className="text-xs text-foreground-muted tabular-nums">
        Showing {startItem}–{endItem} of {totalCount} {label} • Page{" "}
        {currentPage} of {totalPages}
      </p>
      {totalPages > 1 && (
        <div className="flex items-center gap-2">
          {hasPrev ? (
            <Link
              href={prevHref}
              className="inline-flex items-center gap-1 h-8 px-3 rounded-md text-xs font-medium bg-surface border border-border-strong text-foreground hover:bg-surface-muted transition-colors"
            >
              <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Previous</span>
            </Link>
          ) : (
            <span className="inline-flex items-center gap-1 h-8 px-3 rounded-md text-xs font-medium bg-surface-muted border border-border text-foreground-muted opacity-60">
              <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Previous</span>
            </span>
          )}

          {hasNext ? (
            <Link
              href={nextHref}
              className="inline-flex items-center gap-1 h-8 px-3 rounded-md text-xs font-medium bg-surface border border-border-strong text-foreground hover:bg-surface-muted transition-colors"
            >
              <span>Next</span>
              <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          ) : (
            <span className="inline-flex items-center gap-1 h-8 px-3 rounded-md text-xs font-medium bg-surface-muted border border-border text-foreground-muted opacity-60">
              <span>Next</span>
              <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
          )}
        </div>
      )}
    </div>
  );
}
