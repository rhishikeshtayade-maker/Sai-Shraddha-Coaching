"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { ShieldCheck, UserPlus } from "lucide-react";
import { promoteUserToAdminAction } from "@/lib/actions/admins";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { formatDateIST } from "@/lib/date-format";

export interface InstituteAdminItem {
  id: string;
  full_name: string;
  email: string;
  is_active: boolean;
  created_at: string;
}

interface ManageAdminsSectionProps {
  currentUserId: string;
  admins: InstituteAdminItem[];
  loadError?: string | null;
}

export function ManageAdminsSection({
  currentUserId,
  admins,
  loadError,
}: ManageAdminsSectionProps) {
  const router = useRouter();
  const [email, setEmail] = React.useState("");
  const [feedback, setFeedback] = React.useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [isPending, startTransition] = React.useTransition();
  const pendingRef = React.useRef(false);

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pendingRef.current) return;

    const trimmed = email.trim();
    if (!trimmed) {
      setFeedback({ type: "error", text: "Please enter an email address." });
      return;
    }

    pendingRef.current = true;
    setFeedback(null);

    startTransition(async () => {
      try {
        const result = await promoteUserToAdminAction(trimmed);
        if (!result.ok) {
          setFeedback({
            type: "error",
            text: result.error || "Could not promote user to admin.",
          });
          return;
        }

        setFeedback({
          type: "success",
          text: result.message || "User promoted to Admin.",
        });
        setEmail("");
        router.refresh();
      } catch (err) {
        setFeedback({
          type: "error",
          text:
            err instanceof Error
              ? err.message
              : "Network error while promoting admin. Please try again.",
        });
      } finally {
        pendingRef.current = false;
      }
    });
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-2">
          <div className="h-9 w-9 rounded-lg bg-forest/10 text-forest flex items-center justify-center shrink-0">
            <ShieldCheck className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <CardTitle>Manage Admins</CardTitle>
            <CardDescription>
              Promote an existing user account to institute admin by email.
            </CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-6">
        <form onSubmit={handleSubmit} className="space-y-3" noValidate>
          <div className="flex flex-col sm:flex-row sm:items-end gap-3">
            <div className="flex-1">
              <Input
                label="User Email Address"
                type="email"
                name="admin_email"
                autoComplete="email"
                autoCapitalize="none"
                autoCorrect="off"
                placeholder="colleague@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={isPending}
                required
              />
            </div>
            <Button
              type="submit"
              isLoading={isPending}
              className="w-full sm:w-auto shrink-0"
            >
              <UserPlus className="h-4 w-4 mr-1.5" aria-hidden="true" />
              Promote to Admin
            </Button>
          </div>

          <p className="text-xs text-foreground-muted">
            The user must already have an account. Only users in your institute or
            pending users without an institute can be promoted. Your own admin
            account cannot be modified or demoted here.
          </p>

          {feedback && (
            <Alert variant={feedback.type === "success" ? "success" : "error"}>
              {feedback.text}
            </Alert>
          )}
        </form>

        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-foreground">
              Current Institute Admins ({admins.length})
            </h3>
          </div>

          {loadError ? (
            <Alert variant="error">
              Unable to load admin list: {loadError}
            </Alert>
          ) : admins.length === 0 ? (
            <p className="text-sm text-foreground-muted">
              No admin accounts found for this institute.
            </p>
          ) : (
            <ul className="divide-y divide-border rounded-lg border border-border bg-surface">
              {admins.map((admin) => {
                const isSelf = admin.id === currentUserId;
                return (
                  <li
                    key={admin.id}
                    className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 px-4 py-3"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-medium text-foreground truncate">
                          {admin.full_name?.trim() || "Unnamed Admin"}
                        </span>
                        {isSelf && <Badge variant="forest">You</Badge>}
                        <Badge variant={admin.is_active ? "success" : "warning"}>
                          {admin.is_active ? "Active" : "Inactive"}
                        </Badge>
                      </div>
                      <p className="text-xs text-foreground-muted truncate mt-0.5">
                        {admin.email}
                      </p>
                    </div>
                    <span className="text-xs text-foreground-muted shrink-0">
                      Joined {formatDateIST(admin.created_at)}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
