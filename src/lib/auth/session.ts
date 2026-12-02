import { redirect } from "next/navigation";
import { connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getSupabaseEnv } from "@/lib/supabase/env";
import type { AuthenticatedContext, Institute, Profile } from "@/types/database";

/**
 * Fetches the authenticated user, their profile, and their linked institute.
 * Returns null if unauthenticated or if Supabase is not configured.
 */
export async function getAuthContext(): Promise<AuthenticatedContext | null> {
  await connection();
  const { isConfigured } = getSupabaseEnv();
  if (!isConfigured) {
    return null;
  }

  const supabase = await createClient();
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) {
    if (userError && userError.message !== "Auth session missing!") {
      console.warn("[auth:getAuthContext] getUser error:", userError.message);
    }
    return null;
  }

  const shortUid = user.id.slice(0, 8);

  const { data: initialProfile, error: profileError } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .maybeSingle();

  if (profileError) {
    console.error(
      `[auth:getAuthContext] profiles select error for user=${shortUid}:`,
      profileError.code,
      profileError.message
    );
  }

  let profileData = initialProfile as Profile | null;

  // Recover missing profile safely via idempotent SECURITY DEFINER RPC
  if (!profileData) {
    const { data: recoveredProfile, error: rpcError } = await supabase.rpc(
      "ensure_user_profile"
    );
    if (rpcError) {
      console.error(
        `[auth:getAuthContext] ensure_user_profile RPC error for user=${shortUid}:`,
        rpcError.code,
        rpcError.message
      );
    } else if (
      recoveredProfile &&
      typeof recoveredProfile === "object" &&
      "id" in recoveredProfile
    ) {
      console.info(
        `[auth:getAuthContext] recovered profile via RPC for user=${shortUid}`
      );
      profileData = recoveredProfile as Profile;
    } else {
      console.warn(
        `[auth:getAuthContext] ensure_user_profile returned unexpected shape for user=${shortUid}:`,
        typeof recoveredProfile
      );
    }
  }

  if (!profileData) {
    console.error(
      `[auth:getAuthContext] profile still null for user=${shortUid}`
    );
    return null;
  }

  const profile = profileData;
  let institute: Institute | null = null;

  if (profile.institute_id) {
    const { data: instituteData, error: instituteError } = await supabase
      .from("institutes")
      .select("*")
      .eq("id", profile.institute_id)
      .is("deleted_at", null)
      .maybeSingle();

    if (instituteError) {
      console.error(
        `[auth:getAuthContext] institutes select error for user=${shortUid}:`,
        instituteError.code,
        instituteError.message
      );
    }

    if (instituteData) {
      institute = instituteData as Institute;
    }
  }

  return {
    userId: user.id,
    email: user.email ?? profile.email,
    profile,
    institute,
  };
}

/**
 * Requires an authenticated user. Redirects to /login if unauthenticated.
 */
export async function requireAuth(): Promise<AuthenticatedContext> {
  await connection();
  const { isConfigured } = getSupabaseEnv();
  if (!isConfigured) {
    redirect("/login?error=supabase_not_configured");
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const ctx = await getAuthContext();
  if (!ctx) {
    redirect("/login?error=profile_missing");
  }
  return ctx;
}

/**
 * Maps an authenticated user's role & institute state to their portal route.
 */
export function getDefaultPortalPath(
  profile: Pick<Profile, "role" | "institute_id">,
  institute: Institute | null
): string {
  if (!institute || profile.role === "pending") {
    return "/onboarding";
  }
  if (profile.role === "student") {
    return "/student/dashboard";
  }
  if (profile.role === "parent") {
    return "/parent";
  }
  if (profile.role === "tutor") {
    return "/teacher/dashboard";
  }
  return "/admin/dashboard";
}

/**
 * Requires an authenticated institute admin with completed onboarding.
 * Redirects tutors, students, parents, and pending users to their own portals.
 */
export async function requireAdminWithInstitute(): Promise<
  AuthenticatedContext & { institute: Institute }
> {
  const ctx = await requireAuth();

  if (!ctx.institute || ctx.profile.role === "pending") {
    redirect("/onboarding");
  }

  if (ctx.profile.role !== "admin") {
    redirect(getDefaultPortalPath(ctx.profile, ctx.institute));
  }

  return {
    ...ctx,
    institute: ctx.institute,
  };
}

/**
 * Requires an authenticated teacher/tutor linked to an institute.
 */
export async function requireTeacherPortal(): Promise<
  AuthenticatedContext & { institute: Institute }
> {
  const ctx = await requireAuth();

  if (!ctx.institute || ctx.profile.role === "pending") {
    redirect("/onboarding");
  }

  if (ctx.profile.role !== "tutor") {
    redirect(getDefaultPortalPath(ctx.profile, ctx.institute));
  }

  return {
    ...ctx,
    institute: ctx.institute,
  };
}

/**
 * Requires an authenticated student linked to an institute.
 */
export async function requireStudentPortal(): Promise<
  AuthenticatedContext & { institute: Institute }
> {
  const ctx = await requireAuth();

  if (!ctx.institute || ctx.profile.role === "pending") {
    redirect("/onboarding?portal=student");
  }

  if (ctx.profile.role !== "student") {
    redirect(getDefaultPortalPath(ctx.profile, ctx.institute));
  }

  return {
    ...ctx,
    institute: ctx.institute,
  };
}

/**
 * Requires an authenticated parent linked to an institute.
 */
export async function requireParentPortal(): Promise<
  AuthenticatedContext & { institute: Institute }
> {
  const ctx = await requireAuth();

  if (!ctx.institute || ctx.profile.role === "pending") {
    redirect("/onboarding");
  }

  if (ctx.profile.role !== "parent") {
    redirect(getDefaultPortalPath(ctx.profile, ctx.institute));
  }

  return {
    ...ctx,
    institute: ctx.institute,
  };
}

/**
 * Verifies authenticated admin + institute context for Server Actions
 * without throwing a Next.js redirect().
 */
export async function getAuthorizedAdminForAction(): Promise<
  | {
      ok: true;
      supabase: Awaited<ReturnType<typeof createClient>>;
      userId: string;
      instituteId: string;
    }
  | { ok: false; error: string }
> {
  const { isConfigured } = getSupabaseEnv();
  if (!isConfigured) {
    return { ok: false, error: "Supabase is not configured." };
  }

  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return { ok: false, error: "Your session has expired. Please sign in again." };
  }

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("institute_id, role, is_active")
    .eq("id", user.id)
    .single();

  if (profileError || !profile?.institute_id) {
    return { ok: false, error: "Institute onboarding is required." };
  }

  if (profile.role !== "admin" || !profile.is_active) {
    return { ok: false, error: "Admin authorization required." };
  }

  return {
    ok: true,
    supabase,
    userId: user.id,
    instituteId: profile.institute_id,
  };
}

/**
 * Verifies authenticated admin or tutor + institute context for Attendance Server Actions.
 */
export async function getAuthorizedAttendanceActor(): Promise<
  | {
      ok: true;
      supabase: Awaited<ReturnType<typeof createClient>>;
      userId: string;
      instituteId: string;
      role: "admin" | "tutor";
    }
  | { ok: false; error: string }
> {
  const { isConfigured } = getSupabaseEnv();
  if (!isConfigured) {
    return { ok: false, error: "Supabase is not configured." };
  }

  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return { ok: false, error: "Your session has expired. Please sign in again." };
  }

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("institute_id, role, is_active")
    .eq("id", user.id)
    .single();

  if (profileError || !profile?.institute_id) {
    return { ok: false, error: "Institute onboarding is required." };
  }

  if (
    (profile.role !== "admin" && profile.role !== "tutor") ||
    !profile.is_active
  ) {
    return { ok: false, error: "Teacher or admin authorization required." };
  }

  return {
    ok: true,
    supabase,
    userId: user.id,
    instituteId: profile.institute_id,
    role: profile.role,
  };
}
