import { createServerClient } from "@supabase/ssr";
import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { getSupabaseEnv } from "@/lib/supabase/env";

function getSafeNextPath(rawNext: string | null): string {
  if (!rawNext || !rawNext.startsWith("/") || rawNext.startsWith("//")) {
    return "/dashboard";
  }
  return rawNext;
}

export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const oauthError = searchParams.get("error");
  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  const safeNext = getSafeNextPath(searchParams.get("next"));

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
        const p = profile as { role?: string; institute_id?: string | null };
        if (!p.institute_id || p.role === "pending") {
          resolvedTarget = safeNext.startsWith("/student")
            ? "/onboarding?portal=student"
            : "/onboarding";
        } else if (p.role === "student") {
          resolvedTarget = "/student/dashboard";
        } else if (p.role === "parent") {
          resolvedTarget = "/parent";
        } else if (p.role === "tutor") {
          resolvedTarget = "/teacher/dashboard";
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
