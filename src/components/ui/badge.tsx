import * as React from "react";

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: "default" | "forest" | "sage" | "gold" | "success" | "warning" | "danger";
}

const badgeVariants: Record<NonNullable<BadgeProps["variant"]>, string> = {
  default: "bg-surface-muted text-foreground-secondary border-border",
  forest: "bg-forest-soft text-forest border-sage-border",
  sage: "bg-sage-soft text-sage border-sage-border",
  gold: "bg-gold-soft text-gold border-gold-border",
  success: "bg-success-soft text-success border-sage-border",
  warning: "bg-warning-soft text-warning border-gold-border",
  danger: "bg-danger-soft text-danger border-danger/20",
};

export function Badge({
  variant = "default",
  className = "",
  children,
  ...props
}: BadgeProps) {
  return (
    <span
      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium border ${badgeVariants[variant]} ${className}`}
      {...props}
    >
      {children}
    </span>
  );
}
