import { connection } from "next/server";
import { requireAdminWithInstitute } from "@/lib/auth/session";
import { AppShell } from "@/components/layout/app-shell";

export const dynamic = "force-dynamic";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await connection();
  const ctx = await requireAdminWithInstitute();

  return (
    <AppShell profile={ctx.profile} institute={ctx.institute}>
      {children}
    </AppShell>
  );
}
