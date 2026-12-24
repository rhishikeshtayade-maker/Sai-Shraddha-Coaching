"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  getAuthorizedAdminForAction,
  requireAdminWithInstitute,
} from "@/lib/auth/session";

const masterResetSchema = z.object({
  confirmationText: z
    .string()
    .trim()
    .refine((val) => val === "RESET ALL DATA", {
      message: "Confirmation phrase must be RESET ALL DATA.",
    }),
});

export interface MasterResetDeletedCounts {
  notifications: number;
  attendance: number;
  fees: number;
  tests: number;
  students_and_people: number;
  academic_structure: number;
  audit_logs: number;
  non_admin_profiles: number;
}

export interface MasterResetResult {
  ok: boolean;
  error?: string;
  deleted?: MasterResetDeletedCounts;
}

export async function masterResetInstituteDataAction(input: {
  confirmationText: string;
}): Promise<MasterResetResult> {
  const auth = await getAuthorizedAdminForAction();
  if (!auth.ok) {
    return { ok: false, error: auth.error };
  }

  const ctx = await requireAdminWithInstitute();
  if (
    ctx.profile.role !== "admin" ||
    !ctx.profile.is_active ||
    ctx.institute.id !== auth.instituteId
  ) {
    return { ok: false, error: "Active admin authorization required." };
  }

  const parsed = masterResetSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error:
        parsed.error.issues[0]?.message ??
        "Confirmation phrase must be RESET ALL DATA.",
    };
  }

  const { data, error } = await auth.supabase.rpc(
    "master_reset_institute_data",
    { p_confirmation: parsed.data.confirmationText }
  );

  if (error) {
    console.error("[settings:master_reset] RPC error:", error.code, error.message);

    if (error.code === "42883" || error.code === "PGRST202") {
      return {
        ok: false,
        error:
          "Master Reset database migration (20261224000006_master_reset_institute_rpc.sql) has not been applied yet.",
      };
    }

    return {
      ok: false,
      error: error.message || "Master reset failed. No data was changed.",
    };
  }

  revalidatePath("/", "layout");

  const payload =
    data && typeof data === "object"
      ? (data as { deleted?: MasterResetDeletedCounts })
      : null;

  return {
    ok: true,
    deleted: payload?.deleted,
  };
}
