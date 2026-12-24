"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  getAuthorizedAdminForAction,
  requireAdminWithInstitute,
} from "@/lib/auth/session";

const promoteAdminSchema = z.object({
  email: z
    .string()
    .trim()
    .toLowerCase()
    .email("Please enter a valid email address."),
});

export interface PromoteAdminResult {
  ok: boolean;
  message?: string;
  error?: string;
  alreadyAdmin?: boolean;
}

/**
 * Promotes an existing user (by email) to role = 'admin' within the caller's
 * institute_id (or a pending user with no institute yet).
 * Enforces strict server-side admin + institute authorization.
 */
export async function promoteUserToAdminAction(
  rawEmail: string
): Promise<PromoteAdminResult> {
  const auth = await getAuthorizedAdminForAction();
  if (!auth.ok) {
    return { ok: false, error: auth.error };
  }

  // Also ensure active admin & institute session matches requireAdminWithInstitute contract
  const ctx = await requireAdminWithInstitute();
  if (
    ctx.profile.role !== "admin" ||
    !ctx.profile.is_active ||
    ctx.institute.id !== auth.instituteId
  ) {
    return { ok: false, error: "Admin authorization required." };
  }

  const parsed = promoteAdminSchema.safeParse({ email: rawEmail });
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Please enter a valid email address.",
    };
  }

  const targetEmail = parsed.data.email;
  const callerEmail = (ctx.email || ctx.profile.email || "").trim().toLowerCase();

  if (callerEmail && targetEmail === callerEmail) {
    return {
      ok: false,
      error: "You cannot modify or demote your own admin account here.",
    };
  }

  const { data, error } = await auth.supabase.rpc(
    "promote_user_to_institute_admin",
    { p_email: targetEmail }
  );

  if (error) {
    console.error("[admins:promote] RPC error:", error.code, error.message);

    if (error.code === "42883" || error.code === "PGRST202") {
      return {
        ok: false,
        error:
          "Manage Admins database migration (20261224000002_manage_institute_admins_rpc.sql) has not been applied yet.",
      };
    }

    return {
      ok: false,
      error: error.message || "Could not promote user to admin. Please try again.",
    };
  }

  const payload =
    data && typeof data === "object"
      ? (data as { already_admin?: boolean; profile?: { email?: string; full_name?: string } })
      : null;

  revalidatePath("/settings/institute");
  revalidatePath("/admin/dashboard");

  const displayName =
    payload?.profile?.full_name?.trim() || payload?.profile?.email || targetEmail;

  if (payload?.already_admin) {
    return {
      ok: true,
      alreadyAdmin: true,
      message: `${displayName} is already an active admin in your institute.`,
    };
  }

  return {
    ok: true,
    message: `${displayName} has been promoted to Admin for your institute.`,
  };
}
