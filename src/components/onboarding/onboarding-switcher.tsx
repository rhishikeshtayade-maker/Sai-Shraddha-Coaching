"use client";

import * as React from "react";
import { Building2, KeyRound } from "lucide-react";
import { InstituteForm } from "@/components/onboarding/onboarding-form";
import { RedeemCodeForm } from "@/components/onboarding/redeem-code-form";

interface OnboardingSwitcherProps {
  defaultEmail: string;
  defaultPhone: string;
  allowInstituteCreation?: boolean;
}

export function OnboardingSwitcher({
  defaultEmail,
  defaultPhone,
  allowInstituteCreation = true,
}: OnboardingSwitcherProps) {
  const [mode, setMode] = React.useState<"join" | "create">("join");

  if (!allowInstituteCreation) {
    return <RedeemCodeForm />;
  }

  return (
    <div className="space-y-6">
      {/* Mode Selector */}
      <div
        role="tablist"
        aria-label="Onboarding mode"
        className="grid grid-cols-1 sm:grid-cols-2 gap-3"
      >
        <button
          type="button"
          role="tab"
          aria-selected={mode === "join"}
          onClick={() => setMode("join")}
          className={`flex items-start gap-3 p-3.5 rounded-xl border text-left transition-colors cursor-pointer ${
            mode === "join"
              ? "bg-forest-soft border-forest text-foreground"
              : "bg-surface border-border-strong text-foreground-secondary hover:bg-surface-muted"
          }`}
        >
          <div
            className={`h-8 w-8 rounded-lg flex items-center justify-center shrink-0 ${
              mode === "join" ? "bg-forest text-white" : "bg-surface-muted text-foreground-muted"
            }`}
          >
            <KeyRound className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <p className="text-sm font-semibold text-foreground">
              Join with Enrollment Code
            </p>
            <p className="text-xs text-foreground-muted mt-0.5">
              For students, parents, or invited tutors
            </p>
          </div>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={mode === "create"}
          onClick={() => setMode("create")}
          className={`flex items-start gap-3 p-3.5 rounded-xl border text-left transition-colors cursor-pointer ${
            mode === "create"
              ? "bg-forest-soft border-forest text-foreground"
              : "bg-surface border-border-strong text-foreground-secondary hover:bg-surface-muted"
          }`}
        >
          <div
            className={`h-8 w-8 rounded-lg flex items-center justify-center shrink-0 ${
              mode === "create" ? "bg-forest text-white" : "bg-surface-muted text-foreground-muted"
            }`}
          >
            <Building2 className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <p className="text-sm font-semibold text-foreground">
              Create New Institute
            </p>
            <p className="text-xs text-foreground-muted mt-0.5">
              For coaching institute owners &amp; admins
            </p>
          </div>
        </button>
      </div>

      {mode === "join" ? (
        <RedeemCodeForm />
      ) : (
        <InstituteForm
          mode="onboarding"
          defaultValues={{
            email: defaultEmail,
            phone: defaultPhone,
          }}
        />
      )}
    </div>
  );
}
