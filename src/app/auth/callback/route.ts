import { createServerClient } from "@supabase/ssr";
import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { getSupabaseEnv } from "@/lib/supabase/env";
import { sanitizeRedirectPath } from "@/lib/auth/redirect";

export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const oauthError = searchParams.get("error");
  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  const rawRole = searchParams.get("role");
  const expectedRole =
    rawRole === "admin" || rawRole === "tutor" || rawRole === "student"
      ? rawRole
      : undefined;
  const safeNext = sanitizeRedirectPath(searchParams.get("next"), "/dashboard");

  if (oauthError) {
    const errorCode =
      oauthError === "access_denied" ? "oauth_cancelled" : "auth_callback_failed";
    return NextResponse.redirect(`${origin}/login?error=${errorCode}`);
  }

  const { url, anonKey, isConfigured } = getSupabaseEnv();
  if (!isConfigured) {
    return NextResponse.redirect(`${origin}/login?error=supabase_not_configured`);
  }

  const redirectResponse = NextResponse.redirect(`${origin}${safeNext}`);

  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value, options }) => {
          redirectResponse.cookies.set(name, value, options);
        });
      },
    },
  });

  let verified = false;

  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      verified = true;
    }
  } else if (tokenHash && type) {
    const { error } = await supabase.auth.verifyOtp({
      token_hash: tokenHash,
      type,
    });
    if (!error) {
      verified = true;
    }
  }

  if (verified) {
    // Ensure the user's profile exists before redirecting to onboarding/dashboard
    let resolvedTarget = safeNext;
    try {
      const { data: profile } = await supabase.rpc("ensure_user_profile");
      if (profile && typeof profile === "object" && "role" in profile) {
        const p = profile as {
          role?: string;
          is_active?: boolean;
          institute_id?: string | null;
        };
        const startedFromAdminLogin =
          expectedRole === "admin" || safeNext.startsWith("/admin");
        const startedFromTeacherLogin =
          expectedRole === "tutor" || safeNext.startsWith("/teacher");
        const startedFromStudentLogin =
          expectedRole === "student" || safeNext.startsWith("/student");

        if (startedFromAdminLogin && (p.role !== "admin" || p.is_active === false)) {
          await supabase.auth.signOut();
          resolvedTarget =
            p.role === "admin" && p.is_active === false
              ? "/admin/login?error=inactive_account"
              : "/admin/login?error=admin_only";
        } else if (
          startedFromTeacherLogin &&
          (p.role !== "tutor" || p.is_active === false)
        ) {
          await supabase.auth.signOut();
          resolvedTarget =
            p.role === "tutor" && p.is_active === false
              ? "/teacher/login?error=inactive_account"
              : "/teacher/login?error=tutor_only";
        } else if (
          startedFromStudentLogin &&
          p.role !== "pending" &&
          p.institute_id &&
          (p.role !== "student" || p.is_active === false)
        ) {
          await supabase.auth.signOut();
          resolvedTarget =
            p.role === "student" && p.is_active === false
              ? "/student/login?error=inactive_account"
              : "/student/login?error=student_only";
        } else if (!p.institute_id || p.role === "pending") {
          resolvedTarget = startedFromStudentLogin
            ? "/onboarding?mode=student"
            : "/onboarding";
        } else if (p.role === "student") {
          resolvedTarget =
            safeNext !== "/dashboard" && safeNext !== "/student/login"
              ? safeNext
              : "/student/profile";
        } else if (p.role === "tutor") {
          resolvedTarget =
            safeNext !== "/dashboard" && safeNext !== "/teacher/login"
              ? safeNext
              : "/teacher/dashboard";
        } else if (p.role !== "admin") {
          resolvedTarget = "/login?error=portal_unavailable";
        } else if (safeNext === "/dashboard") {
          resolvedTarget = "/admin/dashboard";
        }
      }
    } catch {
      // Non-fatal if recovery RPC is not yet applied
    }

    if (resolvedTarget !== safeNext) {
      const onboardingResponse = NextResponse.redirect(`${origin}${resolvedTarget}`);
      redirectResponse.cookies.getAll().forEach((cookie) => {
        onboardingResponse.cookies.set(cookie);
      });
      return onboardingResponse;
    }

    return redirectResponse;
  }

  return NextResponse.redirect(`${origin}/login?error=auth_callback_failed`);
}
