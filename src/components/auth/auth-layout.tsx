import * as React from "react";
import Link from "next/link";
import { Card, CardContent } from "@/components/ui/card";
import { Alert } from "@/components/ui/alert";
import { InstituteLogo } from "@/components/brand/institute-logo";
import { getSupabaseEnv } from "@/lib/supabase/env";

interface AuthLayoutProps {
  title: string;
  subtitle: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}

export function AuthLayout({ title, subtitle, children, footer }: AuthLayoutProps) {
  const { isConfigured } = getSupabaseEnv();

  return (
    <div className="min-h-screen bg-background flex flex-col justify-center py-10 px-4 sm:px-6">
      <div className="w-full max-w-md mx-auto space-y-6">
        <div className="text-center space-y-2">
          <Link
            href="/"
            className="inline-flex items-center gap-2.5 text-forest hover:opacity-90 transition-opacity"
          >
            <InstituteLogo size="md" />
            <span className="text-lg font-bold tracking-tight text-foreground leading-tight">
              Sai Shraddha Coaching
            </span>
          </Link>
          <h1 className="text-2xl font-bold text-foreground tracking-tight pt-2">
            {title}
          </h1>
          <p className="text-sm text-foreground-muted">{subtitle}</p>
        </div>

        {!isConfigured && (
          <Alert variant="warning" title="Service Temporarily Unavailable">
            Sign-in is temporarily unavailable while configuration is being
            updated. Please try again shortly.
          </Alert>
        )}

        <Card>
          <CardContent className="p-6">{children}</CardContent>
        </Card>

        {footer && <div className="text-center text-sm text-foreground-muted">{footer}</div>}
      </div>
    </div>
  );
}
