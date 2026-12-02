"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { KeyRound, Copy, Check, UserMinus, UserCheck } from "lucide-react";
import {
  generateTeacherEnrollmentCodeAction,
  revokeBatchTeacherCodeAction,
  removeTeacherFromBatchAction,
} from "@/lib/actions/enrollment";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Alert } from "@/components/ui/alert";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";

export interface AssignedTeacherItem {
  teacher_id: string;
  full_name: string;
  email: string;
  assigned_at: string;
}

export interface BatchInviteCodeItem {
  id: string;
  code: string;
  expires_at: string;
}

interface BatchTeacherManagerProps {
  batchId: string;
  batchName: string;
  assignedTeachers: AssignedTeacherItem[];
  activeCodes: BatchInviteCodeItem[];
}

export function BatchTeacherManager({
  batchId,
  batchName,
  assignedTeachers,
  activeCodes,
}: BatchTeacherManagerProps) {
  const router = useRouter();
  const [isGenerating, setIsGenerating] = React.useState(false);
  const [copiedId, setCopiedId] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [teacherToRemove, setTeacherToRemove] =
    React.useState<AssignedTeacherItem | null>(null);
  const [isRemoving, setIsRemoving] = React.useState(false);

  async function handleGenerateCode() {
    setError(null);
    setIsGenerating(true);
    const result = await generateTeacherEnrollmentCodeAction(batchId);
    setIsGenerating(false);

    if (!result.success) {
      setError(result.error ?? "Failed to generate teacher code.");
      return;
    }

    router.refresh();
  }

  async function handleRevokeCode(codeId: string) {
    setError(null);
    const result = await revokeBatchTeacherCodeAction(codeId, batchId);
    if (!result.success) {
      setError(result.error ?? "Failed to revoke code.");
      return;
    }
    router.refresh();
  }

  async function handleConfirmRemoveTeacher() {
    if (!teacherToRemove) return;
    setIsRemoving(true);
    setError(null);
    const result = await removeTeacherFromBatchAction(
      batchId,
      teacherToRemove.teacher_id
    );
    setIsRemoving(false);
    setTeacherToRemove(null);

    if (!result.success) {
      setError(result.error ?? "Failed to remove teacher.");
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
          <CardTitle>Assigned Teachers &amp; Invitations</CardTitle>
          <CardDescription>
            Generate batch-specific invitation codes so teachers only access{" "}
            <span className="font-medium text-foreground">{batchName}</span>
          </CardDescription>
        </div>
        <Button
          type="button"
          size="sm"
          isLoading={isGenerating}
          onClick={handleGenerateCode}
          className="shrink-0"
        >
          <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Generate Teacher Code</span>
        </Button>
      </CardHeader>

      <CardContent className="space-y-5">
        {error && <Alert variant="error">{error}</Alert>}

        {/* Active Invitation Codes */}
        {activeCodes.length > 0 && (
          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-foreground-muted">
              Active Batch Invitation Codes
            </p>
            <div className="space-y-2">
              {activeCodes.map((c) => (
                <div
                  key={c.id}
                  className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-lg bg-forest-soft border border-sage-border"
                >
                  <div>
                    <p className="font-mono text-sm font-bold text-forest tracking-wider">
                      {c.code}
                    </p>
                    <p className="text-[11px] text-foreground-muted">
                      Expires{" "}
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
                      onClick={() => handleRevokeCode(c.id)}
                      className="text-danger hover:bg-danger-soft"
                    >
                      Revoke
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Assigned Teachers */}
        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wider text-foreground-muted">
            Assigned Teachers ({assignedTeachers.length})
          </p>
          {assignedTeachers.length === 0 ? (
            <p className="text-xs text-foreground-muted py-2">
              No teachers assigned to this batch yet. Generate an invitation code above to invite a teacher.
            </p>
          ) : (
            <div className="divide-y divide-border border border-border rounded-lg">
              {assignedTeachers.map((t) => (
                <div
                  key={t.teacher_id}
                  className="p-3 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0 flex items-center gap-2.5">
                    <div className="h-8 w-8 rounded-full bg-sage-soft text-forest flex items-center justify-center shrink-0">
                      <UserCheck className="h-4 w-4" aria-hidden="true" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-foreground truncate">
                        {t.full_name || t.email}
                      </p>
                      <p className="text-xs text-foreground-muted truncate">
                        {t.email}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <Badge variant="sage">Tutor</Badge>
                    <button
                      type="button"
                      onClick={() => setTeacherToRemove(t)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-danger hover:underline cursor-pointer"
                    >
                      <UserMinus className="h-3.5 w-3.5" />
                      <span>Remove</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </CardContent>

      <ConfirmDialog
        open={Boolean(teacherToRemove)}
        title="Remove teacher from batch?"
        description={`Remove ${teacherToRemove?.full_name || teacherToRemove?.email || "this teacher"} from ${batchName}? They will immediately lose access to this batch and its students.`}
        confirmLabel="Remove Teacher"
        isLoading={isRemoving}
        onConfirm={handleConfirmRemoveTeacher}
        onCancel={() => setTeacherToRemove(null)}
      />
    </Card>
  );
}
