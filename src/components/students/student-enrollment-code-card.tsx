"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { KeyRound, Copy, Check, RefreshCw, ShieldCheck } from "lucide-react";
import {
  generateStudentEnrollmentCodeAction,
  revokeEnrollmentCodeAction,
} from "@/lib/actions/enrollment";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Alert } from "@/components/ui/alert";

interface ActiveCodeInfo {
  id: string;
  code: string;
  expires_at: string;
}

interface StudentEnrollmentCodeCardProps {
  studentId: string;
  isLinked: boolean;
  isArchived: boolean;
  activeCode: ActiveCodeInfo | null;
}

export function StudentEnrollmentCodeCard({
  studentId,
  isLinked,
  isArchived,
  activeCode,
}: StudentEnrollmentCodeCardProps) {
  const router = useRouter();
  const [localCode, setLocalCode] = React.useState<string | null | undefined>(
    undefined
  );
  const [isLoading, setIsLoading] = React.useState(false);
  const [copied, setCopied] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const generatedCode =
    localCode !== undefined ? localCode : (activeCode?.code ?? null);

  async function handleGenerate() {
    setError(null);
    setIsLoading(true);
    const result = await generateStudentEnrollmentCodeAction(studentId);
    setIsLoading(false);

    if (!result.success) {
      setError(result.error ?? "Failed to generate enrollment code.");
      return;
    }

    setLocalCode(result.data?.code ?? null);
    router.refresh();
  }

  async function handleRevoke() {
    if (!activeCode) return;
    setError(null);
    setIsLoading(true);
    const result = await revokeEnrollmentCodeAction(activeCode.id, studentId);
    setIsLoading(false);

    if (!result.success) {
      setError(result.error ?? "Failed to revoke code.");
      return;
    }

    setLocalCode(null);
    router.refresh();
  }

  async function handleCopy() {
    if (!generatedCode) return;
    try {
      await navigator.clipboard.writeText(generatedCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Could not copy to clipboard.");
    }
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-2">
        <div>
          <CardTitle className="text-sm">Student Portal Access</CardTitle>
          <CardDescription>
            Issue a single-use code for this student to link their Google or email account
          </CardDescription>
        </div>
        {isLinked ? (
          <Badge variant="success">
            <ShieldCheck className="h-3 w-3" aria-hidden="true" />
            <span>Account Linked</span>
          </Badge>
        ) : (
          <Badge variant="default">Not Linked</Badge>
        )}
      </CardHeader>
      <CardContent className="space-y-3">
        {error && <Alert variant="error">{error}</Alert>}

        {isLinked ? (
          <p className="text-xs text-foreground-secondary">
            This student has linked their user account and can sign in to view
            their batches, schedule, and records.
          </p>
        ) : isArchived ? (
          <p className="text-xs text-foreground-muted">
            Archived students cannot be linked to a portal account.
          </p>
        ) : generatedCode ? (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-lg bg-forest-soft border border-sage-border">
              <div>
                <p className="text-[11px] font-medium text-foreground-muted">
                  Active Enrollment Code
                </p>
                <p className="font-mono text-base font-bold text-forest tracking-wider mt-0.5">
                  {generatedCode}
                </p>
                {activeCode?.expires_at && (
                  <p className="text-[11px] text-foreground-muted mt-0.5">
                    Expires{" "}
                    {new Date(activeCode.expires_at).toLocaleDateString("en-IN", {
                      dateStyle: "medium",
                    })}
                  </p>
                )}
              </div>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleCopy}
                >
                  {copied ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-success" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      <span>Copy</span>
                    </>
                  )}
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  isLoading={isLoading}
                  onClick={handleGenerate}
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Regenerate</span>
                </Button>
                {activeCode && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={isLoading}
                    onClick={handleRevoke}
                    className="text-danger hover:bg-danger-soft"
                  >
                    Revoke
                  </Button>
                )}
              </div>
            </div>
          </div>
        ) : (
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <p className="text-xs text-foreground-secondary">
              Generate a one-time code to share with the student so they can join
              after signing in with Google or email.
            </p>
            <Button
              type="button"
              size="sm"
              isLoading={isLoading}
              onClick={handleGenerate}
              className="shrink-0"
            >
              <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Generate Enrollment Code</span>
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
