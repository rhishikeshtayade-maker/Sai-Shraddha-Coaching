import * as React from "react";
import { AlertCircle, CheckCircle2, Info, AlertTriangle } from "lucide-react";

interface AlertProps {
  variant?: "error" | "success" | "warning" | "info";
  title?: string;
  children: React.ReactNode;
  className?: string;
}

const styles = {
  error: {
    container: "bg-danger-soft border-danger/25 text-danger",
    icon: AlertCircle,
  },
  success: {
    container: "bg-success-soft border-sage-border text-success",
    icon: CheckCircle2,
  },
  warning: {
    container: "bg-warning-soft border-gold-border text-warning",
    icon: AlertTriangle,
  },
  info: {
    container: "bg-forest-soft border-sage-border text-forest",
    icon: Info,
  },
};

export function Alert({
  variant = "info",
  title,
  children,
  className = "",
}: AlertProps) {
  const { container, icon: Icon } = styles[variant];

  return (
    <div
      role={variant === "error" ? "alert" : "status"}
      className={`flex items-start gap-2.5 rounded-lg border px-3.5 py-3 text-sm ${container} ${className}`}
    >
      <Icon className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
      <div className="space-y-0.5 leading-snug">
        {title && <p className="font-semibold text-xs uppercase tracking-wide">{title}</p>}
        <div className="text-xs sm:text-sm">{children}</div>
      </div>
    </div>
  );
}
