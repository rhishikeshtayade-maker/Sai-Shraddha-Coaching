import * as React from "react";
import Link from "next/link";
import { GraduationCap } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Alert } from "@/components/ui/alert";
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
            <div className="h-10 w-10 rounded-xl bg-forest text-white flex items-center justify-center shadow-xs">
              <GraduationCap className="h-5 w-5" aria-hidden="true" />
            </div>
            <span className="text-xl font-bold tracking-tight text-foreground">
              GurukulDesk
            </span>
          </Link>
          <h1 className="text-2xl font-bold text-foreground tracking-tight pt-2">
            {title}
          </h1>
          <p className="text-sm text-foreground-muted">{subtitle}</p>
        </div>

        {!isConfigured && (
          <Alert variant="warning" title="Supabase Not Configured">
            Add <code>NEXT_PUBLIC_SUPABASE_URL</code> and{" "}
            <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code> to <code>.env.local</code>{" "}
            before signing in. See <code>docs/ENVIRONMENT.md</code>.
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
