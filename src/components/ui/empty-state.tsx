import * as React from "react";
import Link from "next/link";
import type { LucideIcon } from "lucide-react";

interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  description: string;
  actionLabel?: string;
  actionHref?: string;
  secondaryNote?: string;
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  actionLabel,
  actionHref,
  secondaryNote,
}: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-8 px-4 rounded-lg border border-dashed border-border-strong bg-surface-muted/40">
      <div className="h-10 w-10 rounded-full bg-forest-soft border border-sage-border flex items-center justify-center text-forest mb-3">
        <Icon className="h-5 w-5" aria-hidden="true" />
      </div>
      <h3 className="text-sm font-semibold text-foreground">{title}</h3>
      <p className="text-xs text-foreground-muted max-w-sm mt-1 leading-relaxed">
        {description}
      </p>
      {actionLabel && actionHref && (
        <Link
          href={actionHref}
          className="mt-4 inline-flex items-center justify-center h-8 px-3 rounded-md text-xs font-medium bg-forest text-white hover:bg-forest-hover transition-colors"
        >
          {actionLabel}
        </Link>
      )}
      {secondaryNote && (
        <p className="text-[11px] text-foreground-muted mt-2.5">{secondaryNote}</p>
      )}
    </div>
  );
}
