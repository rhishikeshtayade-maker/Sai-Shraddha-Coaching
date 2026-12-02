"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { KeyRound, Copy, Check } from "lucide-react";
import {
  generateStudentBatchCodeAction,
  revokeBatchTeacherCodeAction,
} from "@/lib/actions/enrollment";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/alert";

export interface StudentBatchCodeItem {
  id: string;
  code: string;
  expires_at: string;
  uses_count: number;
  max_uses: number;
}

interface BatchStudentCodeCardProps {
  batchId: string;
  batchName: string;
  batchStatus: "active" | "inactive";
  activeCodes: StudentBatchCodeItem[];
}

export function BatchStudentCodeCard({
  batchId,
  batchName,
  batchStatus,
  activeCodes,
}: BatchStudentCodeCardProps) {
  const router = useRouter();
  const [isGenerating, setIsGenerating] = React.useState(false);
  const [copiedId, setCopiedId] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  async function handleGenerate() {
    setError(null);
    setIsGenerating(true);
    const result = await generateStudentBatchCodeAction(batchId);
    setIsGenerating(false);

    if (!result.success) {
      setError(result.error ?? "Failed to generate student enrollment code.");
      return;
    }

    router.refresh();
  }

  async function handleRevoke(codeId: string) {
    setError(null);
    const result = await revokeBatchTeacherCodeAction(codeId, batchId);
    if (!result.success) {
      setError(result.error ?? "Failed to revoke code.");
      return;
    }
    router.refresh();
  }

  async function handleCopy(id: string, code: string) {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      setError("Could not copy code to clipboard.");
    }
  }

  return (
    <Card>
      <CardHeader className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <CardTitle>Student Self-Enrollment Codes</CardTitle>
          <CardDescription>
            Share a batch enrollment code so students can register and join{" "}
            <span className="font-medium text-foreground">{batchName}</span>
          </CardDescription>
        </div>
        <Button
          type="button"
          size="sm"
          disabled={batchStatus !== "active"}
          isLoading={isGenerating}
          onClick={handleGenerate}
          className="shrink-0"
        >
          <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Generate Student Code</span>
        </Button>
      </CardHeader>

      <CardContent className="space-y-3">
        {error && <Alert variant="error">{error}</Alert>}

        {batchStatus !== "active" && (
          <Alert variant="warning">
            Activate this batch to generate new student enrollment codes.
          </Alert>
        )}

        {activeCodes.length === 0 ? (
          <p className="text-xs text-foreground-muted">
            No active student enrollment codes for this batch. Generate one above
            to let students self-enroll.
          </p>
        ) : (
          <div className="space-y-2">
            {activeCodes.map((c) => (
              <div
                key={c.id}
                className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-lg bg-sage-soft/50 border border-sage-border"
              >
                <div>
                  <p className="font-mono text-sm font-bold text-forest tracking-wider">
                    {c.code}
                  </p>
                  <p className="text-[11px] text-foreground-muted">
                    Used {c.uses_count} / {c.max_uses} • Expires{" "}
                    {new Date(c.expires_at).toLocaleDateString("en-IN", {
                      dateStyle: "medium",
                    })}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => handleCopy(c.id, c.code)}
                  >
                    {copiedId === c.id ? (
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
                    variant="ghost"
                    size="sm"
                    onClick={() => handleRevoke(c.id)}
                    className="text-danger hover:bg-danger-soft"
                  >
                    Revoke
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
