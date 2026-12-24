import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getAuthContext, getDefaultPortalPath } from "@/lib/auth/session";
import { AuthLayout } from "@/components/auth/auth-layout";
import { SignupForm } from "@/components/auth/signup-form";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Create Account",
};

export default async function SignupPage() {
  const ctx = await getAuthContext();
  if (ctx) {
    redirect(getDefaultPortalPath(ctx.profile, ctx.institute));
  }

  return (
    <AuthLayout
      title="Create your account"
      subtitle="Join your coaching institute as a student or teacher"
      footer={
        <>
          Already have an account?{" "}
          <Link href="/login" className="font-semibold text-forest hover:underline">
            Sign in
          </Link>
        </>
      }
    >
      <SignupForm />
    </AuthLayout>
  );
}
