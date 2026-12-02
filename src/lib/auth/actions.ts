"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getSupabaseEnv } from "@/lib/supabase/env";
import {
  generateInstituteSlug,
  instituteOnboardingSchema,
  type InstituteOnboardingInput,
} from "@/lib/validations/institute";

export interface ActionResult<T = void> {
  success: boolean;
  error?: string;
  data?: T;
}

export async function signOutAction(): Promise<void> {
  const { isConfigured } = getSupabaseEnv();
  if (isConfigured) {
    const supabase = await createClient();
    await supabase.auth.signOut();
  }
  redirect("/");
}

export async function createInstituteAction(
  input: InstituteOnboardingInput
): Promise<ActionResult<{ instituteId: string }>> {
  const parsed = instituteOnboardingSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Invalid institute details",
    };
  }

  const { isConfigured } = getSupabaseEnv();
  if (!isConfigured) {
    return {
      success: false,
      error: "Supabase is not configured. Check .env.local.",
    };
  }

  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return { success: false, error: "You must be signed in to continue." };
  }

  if (user.user_metadata?.account_intent === "student") {
    return {
      success: false,
      error:
        "Student accounts cannot create an institute. Please join using an institute-issued enrollment code.",
    };
  }

  const { data: callerProfile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();

  if (callerProfile?.role === "student") {
    return {
      success: false,
      error:
        "Student accounts cannot create an institute. Please join using an institute-issued enrollment code.",
    };
  }

  const v = parsed.data;
  const slug = generateInstituteSlug(v.name);

  const { data: instituteId, error: rpcError } = await supabase.rpc(
    "create_institute_onboarding",
    {
      p_name: v.name,
      p_slug: slug,
      p_phone: v.phone || null,
      p_email: v.email || null,
      p_address: v.address || null,
      p_city: v.city || null,
      p_timezone: v.timezone,
      p_academic_year: v.academicYear,
    }
  );

  if (rpcError) {
    if (rpcError.message?.toLowerCase().includes("already belongs to an institute")) {
      revalidatePath("/dashboard");
      revalidatePath("/onboarding");
      return {
        success: true,
        data: { instituteId: "existing" },
      };
    }
    return {
      success: false,
      error: rpcError.message || "Failed to create institute. Please try again.",
    };
  }

  revalidatePath("/dashboard");
  revalidatePath("/onboarding");

  return {
    success: true,
    data: { instituteId: String(instituteId) },
  };
}

export async function updateInstituteAction(
  input: InstituteOnboardingInput
): Promise<ActionResult> {
  const parsed = instituteOnboardingSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Invalid institute details",
    };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { success: false, error: "Authentication required." };
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("institute_id, role")
    .eq("id", user.id)
    .single();

  if (!profile?.institute_id || profile.role !== "admin") {
    return { success: false, error: "Only institute admins can update settings." };
  }

  const v = parsed.data;
  const { error: updateError } = await supabase
    .from("institutes")
    .update({
      name: v.name,
      phone: v.phone || null,
      email: v.email || null,
      city: v.city || null,
      address: v.address || null,
      academic_year: v.academicYear,
      timezone: v.timezone,
    })
    .eq("id", profile.institute_id);

  if (updateError) {
    return { success: false, error: updateError.message };
  }

  await supabase.from("audit_logs").insert({
    institute_id: profile.institute_id,
    actor_id: user.id,
    action: "institute.updated",
    entity_type: "institutes",
    entity_id: profile.institute_id,
    metadata: { name: v.name, academic_year: v.academicYear },
  });

  revalidatePath("/dashboard");
  revalidatePath("/settings/institute");

  return { success: true };
}
